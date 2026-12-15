/**
 * ============================================================================
 * WAREHOUSE DO & PACKING VERIFICATION — GOOGLE APPS SCRIPT BACKEND
 * ============================================================================
 *
 * SETUP INSTRUCTIONS:
 * 1. Create a folder in Google Drive to store all order photos.
 *    Open it and copy its Folder ID from the URL:
 *    https://drive.google.com/drive/folders/THIS_PART_IS_THE_FOLDER_ID
 *
 * 2. Create a Google Sheet to log all orders.
 *    Open it and copy its Sheet ID from the URL:
 *    https://docs.google.com/spreadsheets/d/THIS_PART_IS_THE_SHEET_ID/edit
 *
 * 3. Paste both IDs into the constants below.
 * 4. Click Deploy > New deployment > Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and paste it into the app's Settings.
 */

// 👇👇👇 PASTE YOUR GOOGLE DRIVE FOLDER ID HERE 👇👇👇
var DRIVE_FOLDER_ID = 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE';

// 👇👇👇 PASTE YOUR GOOGLE SHEET ID HERE 👇👇👇
var SPREADSHEET_ID = 'PASTE_YOUR_GOOGLE_SHEET_ID_HERE';

// Photos of SENT orders are moved to Drive Trash this many days after sending.
// (Sheet rows are kept. Pending orders are never touched.)
var PHOTO_KEEP_DAYS = 60;

// Sheet tab name (created automatically if it does not exist yet)
var SHEET_NAME = 'Orders';

var HEADERS = [
  'Timestamp',
  'DO Number',
  'Date',
  'Customer Name',
  'Delivery Address',
  'Item Count',
  'Items JSON',
  'Status',
  'Courier Name',
  'Tracking Number',
  'Drive Folder ID',
  'Drive Folder URL',
  'Completed At',
  'Doc Type'
];

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function validateConfig_() {
  if (!DRIVE_FOLDER_ID || DRIVE_FOLDER_ID.indexOf('PASTE_') === 0) {
    throw new Error('DRIVE_FOLDER_ID is not configured in Code.gs.');
  }
  if (!SPREADSHEET_ID || SPREADSHEET_ID.indexOf('PASTE_') === 0) {
    throw new Error('SPREADSHEET_ID is not configured in Code.gs.');
  }
}

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getRange(1, HEADERS.length).getValue() === '') {
    // Older sheet: add any new header columns (e.g. Doc Type) without touching data.
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  }
  return sheet;
}

function sanitizeFolderName_(doNumber) {
  var cleaned = String(doNumber || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-');
  return cleaned || ('DO_' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss'));
}

function getOrCreateOrderFolder_(doNumber, existingFolderId) {
  if (existingFolderId) {
    try {
      return DriveApp.getFolderById(existingFolderId);
    } catch (err) {
      // Fall back to searching inside the main parent folder.
    }
  }

  var rootFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var folderName = sanitizeFolderName_(doNumber);
  var matches = rootFolder.getFoldersByName(folderName);
  if (matches.hasNext()) {
    return matches.next();
  }
  return rootFolder.createFolder(folderName);
}

function savePhotosToFolder_(folder, photos) {
  if (!photos || !photos.length) return [];
  var saved = [];
  for (var i = 0; i < photos.length; i++) {
    var photo = photos[i];
    if (!photo || !photo.base64) continue;
    var base64Data = String(photo.base64);
    var commaIdx = base64Data.indexOf(',');
    if (commaIdx !== -1) {
      base64Data = base64Data.substring(commaIdx + 1);
    }
    var bytes = Utilities.base64Decode(base64Data);
    var mimeType = photo.mimeType || 'image/jpeg';
    var fileName = photo.fileName || ('PHOTO_' + (i + 1) + '.jpg');
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    var createdFile = folder.createFile(blob);
    saved.push({
      id: createdFile.getId(),
      fileName: createdFile.getName(),
      url: createdFile.getUrl()
    });
  }
  return saved;
}

function inferCategoryFromFileName_(fileName) {
  var upper = String(fileName || '').toUpperCase();
  if (upper.indexOf('DO_') === 0) return 'DO';
  if (upper.indexOf('ITEM_') === 0) return 'ITEM';
  if (upper.indexOf('CARTON_') === 0) return 'CARTON';
  if (upper.indexOf('WAYBILL_') === 0) return 'WAYBILL';
  return 'CARTON';
}

function findPendingRowIndex_(sheet, rowIndexHint, doNumber) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;

  if (rowIndexHint && rowIndexHint >= 2 && rowIndexHint <= lastRow) {
    var hintDo = String(sheet.getRange(rowIndexHint, 2).getValue() || '').trim();
    if (hintDo === String(doNumber || '').trim()) {
      return rowIndexHint;
    }
  }

  var data = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  for (var i = data.length - 1; i >= 0; i--) {
    var rowDo = String(data[i][1] || '').trim();
    var rowStatus = String(data[i][7] || '').trim().toUpperCase();
    if (rowDo === String(doNumber || '').trim() && rowStatus === 'PENDING WAYBILL') {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Handles POST requests:
 * 1) action: "create_order" -> creates Drive folder, saves photos, appends Sheet row.
 * 2) action: "complete_waybill" -> saves waybill + parcel-outside photos to existing Drive folder, updates Sheet row to COMPLETED.
 * 3) action: "delete_order" -> deletes a PENDING WAYBILL row and moves its Drive folder to Trash.
 * 4) action: "update_tracking" -> corrects courier / tracking no. on an order.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    validateConfig_();
    lock.waitLock(25000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Missing request body.' });
    }

    var payload = JSON.parse(e.postData.contents);
    var action = payload.action || 'create_order';
    var sheet = getOrCreateSheet_();
    var nowIso = new Date().toISOString();

    if (action === 'create_order') {
      var doNumber = String(payload.do_number || '').trim() || ('DO-' + Date.now());
      var status = payload.status === 'COMPLETED' ? 'COMPLETED' : 'PENDING WAYBILL';
      var orderFolder = getOrCreateOrderFolder_(doNumber, '');
      savePhotosToFolder_(orderFolder, payload.photos || []);

      var items = Array.isArray(payload.items) ? payload.items : [];
      var itemsJson = JSON.stringify(items);
      if (itemsJson.length > 48000) {
        itemsJson = JSON.stringify(items.slice(0, 100));
      }

      var rowValues = [
        nowIso,
        doNumber,
        String(payload.date || ''),
        String(payload.customer_name || ''),
        String(payload.delivery_address || ''),
        items.length,
        itemsJson,
        status,
        String(payload.courier_name || ''),
        String(payload.tracking_number || ''),
        orderFolder.getId(),
        orderFolder.getUrl(),
        status === 'COMPLETED' ? nowIso : '',
        String(payload.doc_type || 'DO').toUpperCase() === 'SO' ? 'SO' : 'DO'
      ];

      sheet.appendRow(rowValues);
      var newRowIndex = sheet.getLastRow();

      return jsonResponse_({
        ok: true,
        do_number: doNumber,
        status: status,
        rowIndex: newRowIndex,
        drive_folder_id: orderFolder.getId(),
        drive_folder_url: orderFolder.getUrl()
      });
    }

    if (action === 'complete_waybill') {
      var targetDo = String(payload.do_number || '').trim();
      var targetRow = findPendingRowIndex_(sheet, Number(payload.rowIndex || 0), targetDo);
      if (targetRow === -1) {
        return jsonResponse_({
          ok: false,
          error: 'Could not find a PENDING WAYBILL order for DO: ' + targetDo
        });
      }

      var existingFolderId = String(
        payload.drive_folder_id || sheet.getRange(targetRow, 11).getValue() || ''
      ).trim();

      var folder = getOrCreateOrderFolder_(targetDo, existingFolderId);
      savePhotosToFolder_(folder, payload.photos || []);

      sheet.getRange(targetRow, 8).setValue('COMPLETED');
      sheet.getRange(targetRow, 9).setValue(String(payload.courier_name || ''));
      sheet.getRange(targetRow, 10).setValue(String(payload.tracking_number || ''));
      sheet.getRange(targetRow, 11).setValue(folder.getId());
      sheet.getRange(targetRow, 12).setValue(folder.getUrl());
      sheet.getRange(targetRow, 13).setValue(nowIso);

      return jsonResponse_({
        ok: true,
        do_number: targetDo,
        status: 'COMPLETED',
        rowIndex: targetRow,
        drive_folder_id: folder.getId(),
        drive_folder_url: folder.getUrl()
      });
    }

    if (action === 'update_tracking') {
      // Fix courier / tracking no. on an order that was already marked sent.
      var upDo = String(payload.do_number || '').trim();
      var upRow = -1;
      var upLast = sheet.getLastRow();
      var upHint = Number(payload.rowIndex || 0);
      if (upHint >= 2 && upHint <= upLast &&
          String(sheet.getRange(upHint, 2).getValue() || '').trim() === upDo) {
        upRow = upHint;
      } else if (upLast >= 2) {
        var upData = sheet.getRange(2, 1, upLast - 1, 2).getValues();
        for (var u = upData.length - 1; u >= 0; u--) {
          if (String(upData[u][1] || '').trim() === upDo) { upRow = u + 2; break; }
        }
      }
      if (upRow === -1) {
        return jsonResponse_({ ok: false, error: 'Could not find order: ' + upDo });
      }
      sheet.getRange(upRow, 9).setValue(String(payload.courier_name || ''));
      sheet.getRange(upRow, 10).setValue(String(payload.tracking_number || ''));
      return jsonResponse_({ ok: true, do_number: upDo });
    }

    if (action === 'delete_order') {
      var delDo = String(payload.do_number || '').trim();
      var delRow = findPendingRowIndex_(sheet, Number(payload.rowIndex || 0), delDo);
      if (delRow === -1) {
        return jsonResponse_({
          ok: false,
          error: 'Could not find a pending order for DO: ' + delDo + ' (maybe already deleted or shipped).'
        });
      }

      // Only pending orders can be deleted — never a shipped one.
      var delStatus = String(sheet.getRange(delRow, 8).getValue() || '').trim().toUpperCase();
      if (delStatus !== 'PENDING WAYBILL') {
        return jsonResponse_({ ok: false, error: 'Only pending orders can be deleted.' });
      }

      // Move the order's photo folder to Google Drive Trash (recoverable for 30 days).
      var delFolderId = String(
        payload.drive_folder_id || sheet.getRange(delRow, 11).getValue() || ''
      ).trim();
      if (delFolderId) {
        try {
          DriveApp.getFolderById(delFolderId).setTrashed(true);
        } catch (trashErr) {
          // Folder already gone — still remove the Sheet row.
        }
      }

      sheet.deleteRow(delRow);
      return jsonResponse_({ ok: true, do_number: delDo });
    }

    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

/**
 * Handles GET requests:
 * 1) ?action=pending -> returns all PENDING WAYBILL rows from Google Sheets.
 * 2) ?action=photos&folderId=...&doNumber=...&types=CARTON_,WAYBILL_ -> returns base64 photos from Drive.
 * 3) ?action=ping -> verifies Web App connectivity & config.
 */
function doGet(e) {
  try {
    validateConfig_();
    var params = (e && e.parameter) ? e.parameter : {};
    var action = params.action || 'pending';

    if (action === 'ping') {
      DriveApp.getFolderById(DRIVE_FOLDER_ID).getName();
      getOrCreateSheet_();
      return jsonResponse_({ ok: true, message: 'Backend configured and ready.' });
    }

    if (action === 'pending') {
      var sheet = getOrCreateSheet_();
      var lastRow = sheet.getLastRow();
      if (lastRow < 2) {
        return jsonResponse_({ ok: true, orders: [] });
      }

      var rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
      var pendingOrders = [];

      for (var i = rows.length - 1; i >= 0; i--) {
        var row = rows[i];
        var status = String(row[7] || '').trim().toUpperCase();
        if (status !== 'PENDING WAYBILL') continue;

        var parsedItems = [];
        try {
          parsedItems = row[6] ? JSON.parse(String(row[6])) : [];
        } catch (parseErr) {
          parsedItems = [];
        }

        pendingOrders.push({
          rowIndex: i + 2,
          doc_type: String(row[13] || 'DO').toUpperCase() === 'SO' ? 'SO' : 'DO',
          created_at: String(row[0] || ''),
          do_number: String(row[1] || ''),
          date: String(row[2] || ''),
          customer_name: String(row[3] || ''),
          delivery_address: String(row[4] || ''),
          item_count: Number(row[5] || parsedItems.length || 0),
          items: parsedItems,
          status: 'PENDING WAYBILL',
          drive_folder_id: String(row[10] || ''),
          drive_folder_url: String(row[11] || '')
        });
      }

      return jsonResponse_({ ok: true, orders: pendingOrders });
    }

    if (action === 'photos') {
      var folderId = String(params.folderId || '').trim();
      var doNumber = String(params.doNumber || '').trim();
      var typesParam = String(params.types || '').trim();
      var allowedPrefixes = typesParam
        ? typesParam.split(',').map(function(s) { return s.trim().toUpperCase(); }).filter(Boolean)
        : [];

      var folder = null;
      if (folderId) {
        try {
          folder = DriveApp.getFolderById(folderId);
        } catch (err) {
          folder = null;
        }
      }
      if (!folder && doNumber) {
        var rootFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
        var matches = rootFolder.getFoldersByName(sanitizeFolderName_(doNumber));
        if (matches.hasNext()) {
          folder = matches.next();
        }
      }

      if (!folder) {
        return jsonResponse_({ ok: false, error: 'Order Drive folder not found.' });
      }

      var files = folder.getFiles();
      var photos = [];

      while (files.hasNext()) {
        var file = files.next();
        var fileName = file.getName();
        var upperName = fileName.toUpperCase();

        if (allowedPrefixes.length > 0) {
          var matched = false;
          for (var p = 0; p < allowedPrefixes.length; p++) {
            if (upperName.indexOf(allowedPrefixes[p]) === 0) {
              matched = true;
              break;
            }
          }
          if (!matched) continue;
        }

        var blob = file.getBlob();
        var mimeType = blob.getContentType() || 'image/jpeg';
        if (mimeType.indexOf('image/') !== 0) continue;

        var base64 = Utilities.base64Encode(blob.getBytes());
        photos.push({
          id: file.getId(),
          fileName: fileName,
          category: inferCategoryFromFileName_(fileName),
          mimeType: mimeType,
          base64: base64,
          sizeBytes: blob.getBytes().length
        });
      }

      photos.sort(function(a, b) {
        return a.fileName.localeCompare(b.fileName);
      });

      return jsonResponse_({ ok: true, photos: photos });
    }

    return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * AUTO-CLEANUP: moves the photo folder of every SENT (COMPLETED) order older than
 * PHOTO_KEEP_DAYS to Google Drive Trash. Drive empties Trash after 30 days.
 * The Sheet row stays (DO, customer, items, courier, tracking no.); its Drive
 * folder cells are replaced with a note so the row is not processed again.
 * Runs once a day after you run setupAutoCleanup() one time.
 */
function cleanupOldPhotos() {
  validateConfig_();
  var sheet = getOrCreateSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  var rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  var cutoff = Date.now() - PHOTO_KEEP_DAYS * 24 * 60 * 60 * 1000;
  var startedAt = Date.now();
  var cleaned = 0;

  for (var i = 0; i < rows.length; i++) {
    // Apps Script stops after 6 minutes; leave the rest for tomorrow's run.
    if (Date.now() - startedAt > 4.5 * 60 * 1000) break;

    var row = rows[i];
    var status = String(row[7] || '').trim().toUpperCase();
    var folderId = String(row[10] || '').trim();
    if (status !== 'COMPLETED' || !folderId) continue;

    var sentAt = new Date(row[12] || row[0]).getTime();
    if (!sentAt || isNaN(sentAt) || sentAt > cutoff) continue;

    try {
      DriveApp.getFolderById(folderId).setTrashed(true);
    } catch (err) {
      // Folder already gone.
    }
    sheet.getRange(i + 2, 11, 1, 2).setValues([[
      '',
      'Photos removed after ' + PHOTO_KEEP_DAYS + ' days'
    ]]);
    cleaned++;
  }
  return cleaned;
}

/** Run this ONCE from the Apps Script editor to turn on the daily cleanup (3-4 AM). */
function setupAutoCleanup() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var t = 0; t < triggers.length; t++) {
    if (triggers[t].getHandlerFunction() === 'cleanupOldPhotos') {
      ScriptApp.deleteTrigger(triggers[t]);
    }
  }
  ScriptApp.newTrigger('cleanupOldPhotos').timeBased().everyDays(1).atHour(3).create();
}

/** Run this to turn the daily cleanup OFF again. */
function stopAutoCleanup() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var t = 0; t < triggers.length; t++) {
    if (triggers[t].getHandlerFunction() === 'cleanupOldPhotos') {
      ScriptApp.deleteTrigger(triggers[t]);
    }
  }
}
