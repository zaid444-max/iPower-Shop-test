const basicAuth = require("express-basic-auth");
require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const compression = require('compression');
const ExcelJS = require("exceljs");
const cheerio = require('cheerio');
const app = express();
const os = require("os");
const PORT = process.env.PORT || 3000;
const multer = require('multer');
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");
const io = require('socket.io-client');

app.use(cors()); // allow all origins, all methods by default

app.use(compression());

// Increase limit to, say, 20MB
app.use(express.json({ limit: "20mb" }));

// Serve static frontend files
app.use(express.static("public")); // Serve frontend files

if (os.hostname() !== 'ipowerdragon') app.use(basicAuth({ users: { "ipower": "ipoweripower" }, challenge: true, unauthorizedResponse: "Access denied" }));

let dbConfig;
let r2Config;
const DB = {
  host: "turntable.proxy.rlwy.net",
  port: 39457,
  user: 'root',
  password: "JYaNxDIJrISpgzgknrubTpyTIvTKJFRv",
  database: 'railway',
}
if (process.env.DB_HOST) {
  dbConfig = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true
  };
  r2Config = {
    accountId: process.env.R2_ACCOUNT_ID,
    accessKey: process.env.R2_ACCESS_KEY,
    secretKey: process.env.R2_SECRET_KEY,
    bucket: process.env.R2_BUCKET,
    publicUrl: process.env.R2_PUBLIC_URL
  };

} else {
  dbConfig = {
    host: DB.host,
    port: 39457,
    user: DB.user,
    password: DB.password,
    database: DB.database,
    multipleStatements: true
  };

  r2Config = {
    accountId: 'fdb0ec7f48960705f8d50d89682c9d60',
    accessKey: '88d19cce025b253670bc8263e94782b6',
    secretKey: 'c1e382886e7fec60167194f399370d76e3bbc0f1c6aa4624f1483bd958d9787f',
    bucket: 'items-images',
    publicUrl: 'https://pub-4cb5e89fc6c2487ba123bd2524d407c4.r2.dev'
  };
}

const db = mysql.createPool(dbConfig);

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${r2Config.accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: r2Config.accessKey,
    secretAccessKey: r2Config.secretKey,
  },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed!'), false);
  },
});

// ✅ Whenever a new connection is made, set the timezone
db.on("connection", (connection) => {
  connection.query("SET time_zone = '+03:00'");
});

// Safe universal DB query helper
// ✅ Logs the error so you know what went wrong
// ✅ Returns an empty array if the query fails (prevents crashes)
// ✅ Can be used for SELECT, INSERT, UPDATE, DELETE
const dbQuery = async (sql, params = []) => {
  try {
    const [rows] = await db.promise().query(sql, params);
    return rows;
  } catch (err) {
    console.error('DB Query Error:', err);
    return [];
  }
};

console.log('MySQL pool initialized');

const consol = console.log;
// start--------------------- Socket ---------------------
// Replace this URL with your actual Railway URL for App A
const appAUrl = process.env.DB_HOST ? `http://localhost:3001` : 'https://ipower-website-zaid.up.railway.app';
const socket = io(appAUrl);

socket.on('connect', () => {
  // console.log('Connected to App A!');

  // Send a message to App A
  socket.emit('messageFromB', 'Hey App A, how is it going?');
});

// Listen for the reply from App A
socket.on('messageFromA', (data) => {
  // console.log('App A replied:', data);
});
// end--------------------- Socket ---------------------

const axios = require('axios');
const FormData = require('form-data');

// Replace with your Telegram bot token and chat ID
const botToken = '8047416001:AAHZ5br3LKBYCpB-9BaQg2BL8LTuvcwtubc';
const chatId = '1984543970';

async function sendFileToTelegram(filePath) {
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('document', fs.createReadStream(filePath));

  try {
    const response = await axios.post(
      `https://api.telegram.org/bot${botToken}/sendDocument`,
      form,
      { headers: form.getHeaders() }
    );

    // console.log("Telegram Response:", response.data);

  } catch (err) {
    console.error("Telegram ERROR:", err.response?.data || err.message);
  }
}

// ---------- helper: fix MySQL datetime ----------
function fixDate(value) {
  if (value === null) return null;

  // mysql2 returns Date objects for DATETIME/TIMESTAMP
  if (value instanceof Date) {
    return value.toISOString().slice(0, 19).replace("T", " ");
  }

  // handle JS date strings
  if (typeof value === "string") {
    const d = new Date(value);
    if (!isNaN(d.getTime())) {
      return d.toISOString().slice(0, 19).replace("T", " ");
    }
  }

  return value;
}

// ---------- BACKUP API ----------
app.get("/backup-db", async (req, res) => {
  try {
    const connection = mysql.createConnection({
      host: "turntable.proxy.rlwy.net",
      port: 39457,
      user: 'root',
      password: "JYaNxDIJrISpgzgknrubTpyTIvTKJFRv",
      database: 'railway',
    }).promise();

    // Get all tables
    const [tables] = await connection.query("SHOW TABLES");
    let dump = "";

    // Disable FK checks (important)
    dump += "SET FOREIGN_KEY_CHECKS=0;\n\n";

    for (let row of tables) {
      const table = Object.values(row)[0];

      // Drop table if exists
      dump += `DROP TABLE IF EXISTS \`${table}\`;\n`;

      // Create table
      const [create] = await connection.query(
        `SHOW CREATE TABLE \`${table}\``
      );
      dump += create[0]["Create Table"] + ";\n\n";

      // Table data
      const [rows] = await connection.query(`SELECT * FROM \`${table}\``);

      for (let r of rows) {
        dump += `INSERT INTO \`${table}\` VALUES (${Object.values(r)
          .map(v => {
            if (v === null) return "NULL";

            const fixed = fixDate(v);
            const safe = String(fixed).replace(/'/g, "\\'");

            return `'${safe}'`;
          })
          .join(",")});\n`;
      }

      dump += "\n";
    }

    dump += "SET FOREIGN_KEY_CHECKS=1;\n";

    // Railway-safe path
    const backupPath = "/tmp/backup.sql";
    fs.writeFileSync(backupPath, dump);

    // Send to Telegram
    await sendFileToTelegram(backupPath);

    // Clean up
    fs.unlinkSync(backupPath);

    res.json({ success: true });

  } catch (err) {
    console.error("BACKUP ERROR:", err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.post('/api/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    // Optional: Delete old image if needed
    const oldImageUrl = req.body.oldImageUrl;
    if (oldImageUrl && oldImageUrl.includes('.r2.dev')) {
      const oldFileName = oldImageUrl.split('/').pop();
      if (oldFileName) {
        const deleteCommand = new DeleteObjectCommand({
          Bucket: r2Config.bucket,
          Key: oldFileName,
        });
        await r2Client.send(deleteCommand);
      }
    }

    const file = req.file;
    const fileName = `${Date.now()}-${file.originalname.replace(/\\s+/g, '-')}`;
    const command = new PutObjectCommand({
      Bucket: r2Config.bucket,
      Key: fileName,
      Body: file.buffer,
      ContentType: file.mimetype,
    });
    await r2Client.send(command);

    const baseUrl = r2Config.publicUrl.endsWith('/') ? r2Config.publicUrl : r2Config.publicUrl + '/';
    const imageUrl = `${baseUrl}${fileName}`;

    res.json({
      success: true,
      message: 'Image uploaded successfully',
      fileName,
      url: imageUrl,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upload image', details: error.message });
  }
});

app.get('/health', (req, res) => {
  res.send('OK');
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

app.get('/replaceNewStockInvs', (req, res) => {
  db.query('SELECT * FROM stockentinvs', (err, stockInvs) => {
    if (err) { console.error(err); return res.status(500); }
    const newStockItems = [];
    for (const inv of stockInvs) {
      const invoiceId = inv.id;
      const items = inv?.items;
      if (!items) continue;
      for (const i of items) {
        newStockItems.push({
          inv_id: invoiceId,
          itemId: i.itemId,
          quantity: i.quantity,
          lastQuantity: i.lastQuantity,
          buyPrice: i.buyPrice
        })
      }
    }
    if (newStockItems.length === 0) return res.json({ success: false });
    const values = [];
    const placeHols = newStockItems.map(i => `(?, ?, ?, ?, ?)`).join(', ');
    for (const i of newStockItems) values.push(i.inv_id, i.itemId, i.quantity, i.lastQuantity, i.buyPrice);
    const sql = `INSERT INTO stockitems (inv_id, itemId, quantity, lastQuantity, buyPrice) VALUES ${placeHols}`;
    db.query(sql, values, (err) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ success: true })
    })
  })
})

app.get('/replaceNewPosInvs', (req, res) => {
  db.query('SELECT * FROM posinvoices', (err, posInvs) => {
    if (err) { console.error(err); return res.status(500); }
    const newPosItems = [];
    const newtargStockInvs = [];
    for (const inv of posInvs) {
      const invoiceId = inv.id;
      const items = inv?.items;
      if (!items) continue;
      for (const i of items) {
        const $ = cheerio.load(i);
        const $row = $('<tr>' + i + '</tr>');
        const itemId = Number($row.find('.id-span').text());
        const quantity = Number($row.find('.quantity-td').text()) || 1;
        const sellPrice = Number($row.find('.price-td').text().split(' ')[0].replace(/,/g, ''));
        const targetInvTd = i.match(/\(\d+-\d+\)/g);
        if (invoiceId === 756040 || invoiceId === 756216 || invoiceId === 756609 || !targetInvTd || invoiceId === 765241) continue;
        newPosItems.push({
          pos_id: invoiceId,
          itemId: itemId,
          quantity: quantity,
          sellPrice: sellPrice,
        })
        targetInvTd.forEach(piece => {
          const entire = piece.replace('(', '').replace(')', '');
          const quantity2 = Number(entire.split('-')[0]);
          const stockInv_id = Number(entire.split('-')[1]);
          newtargStockInvs.push({
            pos_id: invoiceId,
            itemId: itemId,
            quantity: quantity2,
            stockInv_id: stockInv_id
          })
        })
      }
    }
    if (newPosItems.length === 0) return res.json({ success: false });
    const values = [];
    const placeHols = newPosItems.map(i => `(?, ?, ?, ?)`).join(', ');
    for (const i of newPosItems) values.push(i.pos_id, i.itemId, i.quantity, i.sellPrice);
    const sql = `INSERT INTO positems (pos_id, itemId, quantity, sellPrice) VALUES ${placeHols}`;
    db.query(sql, values, (err) => {
      if (err) { console.error(err); return res.status(500) }
    })

    if (newtargStockInvs.length === 0) return res.json({ success: false });
    const values2 = [];
    const placeHols2 = newtargStockInvs.map(i => `(?, ?, ?, ?)`).join(', ');
    for (const i of newtargStockInvs) values2.push(i.pos_id, i.itemId, i.quantity, i.stockInv_id);
    const sql2 = `INSERT INTO targstockinvs (pos_id, itemId, quantity, stockInv_id) VALUES ${placeHols2}`;
    db.query(sql2, values2, (err) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ success: true })
    })
  })
})

// Items:-----------

const filtItemsQuery = `
  SELECT
    i.id,
    b.name AS brand_name,
    m.name AS model_name,
    cl.name AS color_name,
    c.name AS category_name,
    q.name AS quality_name,
    i.quantity,
    i.buyPrice,
    i.priceOne,
    i.display_order,
    i.changingId,
    i.SKU,
    i.boxId,
    i.disable,
    i.noExcel,
    i.discription,
    c.circle_ball AS ball
  FROM items i
  JOIN brand b ON i.brand = b.id
  JOIN model m ON i.model = m.id
  JOIN color cl ON i.color = cl.id
  JOIN category c ON i.category = c.id
  JOIN quality q ON i.quality = q.id
  ORDER BY i.display_order;
`

const stockAndStockItemsQry = invId => `
  SELECT
    stockentinvs.id,
    DATE_FORMAT(stockentinvs.nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
    stockentinvs.sku,
    stockentinvs.invStatus,
    stockentinvs.remark,
    JSON_ARRAYAGG(JSON_OBJECT(
      'id', stockitems.id,
      'inv_id', stockitems.inv_id,
      'itemId', stockitems.itemId,
      'quantity', stockitems.quantity,
      'lastQuantity', stockitems.lastQuantity,
      'buyPrice', stockitems.buyPrice
    )) AS items
  FROM stockentinvs
  LEFT JOIN
  stockitems ON stockitems.inv_id = stockentinvs.id
  ${invId ? ` WHERE stockentinvs.id = ?` : ''}
  GROUP BY stockentinvs.id
`;

let loanEditFilterQry = `SELECT
  l.id,
  l.amount,
  l.oldAmount,
  l.invoiceNum,
  DATE_FORMAT(pisInv.newDate, "%W, %Y-%m-%d %h:%i:%s %p") AS posNowDate,
  DATE_FORMAT(l.nowDate, "%W, %Y-%m-%d %h:%i:%s %p") AS loanNowDate,
  l.note,
  l.is_my_loan,
  workers.name,
  pisInv.invStatus
  FROM loans l
  LEFT JOIN posinvoices pisInv ON l.invoiceNum = pisInv.id
  LEFT JOIN workers ON l.worker_id = workers.id
  WHERE l.customer_id = ?`;

const allPosInvs = `
 SELECT posinvoices.id,
    DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    posinvoices.items,
    customers.name AS customer_name,
    deliveries.name AS delivery_name,
    workers.name AS worker_name,
    posinvoices.total,
    posinvoices.discount,
    posinvoices.netTotal,
    posinvoices.note,
    posinvoices.invStatus,
    posinvoices.totalQuantity,
    posinvoices.customerId,
    posinvoices.delFee,
    posinvoices.deliveryId,
    posinvoices.workerId,
    posinvoices.orders,
    posinvoices.priceLevel,
    posinvoices.computerName,
    posinvoices.itemIds,
    GROUP_CONCAT(DISTINCT CONCAT(brand.name, ' ', model.name, ' ', category.name, ' ', quality.name) SEPARATOR ', ') AS itName,
    JSON_ARRAYAGG(JSON_OBJECT(
    'inv_id', positems.pos_id,
    'itemId', positems.itemId,
    'quantity', positems.quantity,
    'sellPrice', positems.sellPrice,
    'targstockinvs', (
    SELECT JSON_ARRAYAGG(
    JSON_OBJECT(
    'quantity', targstockinvs.quantity,
    'stockInv_id', targstockinvs.stockInv_id,
    'buyPrice', stockitems.buyPrice
    )
    )
    FROM targstockinvs
    LEFT JOIN stockitems
    ON stockitems.inv_id = targstockinvs.stockInv_id
    AND stockitems.itemId = targstockinvs.itemId
    WHERE targstockinvs.pos_id = positems.pos_id
    AND targstockinvs.itemId = positems.itemId
    ),
    'sku', items.SKU,
    'boxId', items.boxId,
    'existQnt', items.quantity,
    'discrip', items.discription,
    'name', CONCAT(brand.name, ' ', model.name, ' ', category.name, ' ', quality.name)
    )) AS posItems
  FROM posinvoices
  JOIN customers ON customers.id = posinvoices.customerId
  LEFT JOIN deliveries ON deliveries.id = posinvoices.deliveryId
  LEFT JOIN workers ON workers.id = posinvoices.workerId
  LEFT JOIN positems ON positems.pos_id = posinvoices.id
  LEFT JOIN items ON items.id = positems.itemId
  LEFT JOIN brand ON brand.id = items.brand
  LEFT JOIN model ON model.id = items.model
  LEFT JOIN category ON category.id = items.category
  LEFT JOIN quality ON quality.id = items.quality
`

// Fetch the biggest number from items
app.get(`/biggestId`, (req, res) => {
  const idType = req.query.idType;
  const sql = `SELECT IFNULL(MAX(${idType}), 0) + 1 AS Changing_id FROM items`;
  db.query(sql, (err, item) => {
    if (err) { console.error(err); return res.status(500) }
    item = item[0];
    res.json({ item })
  })
})

// Fetch all items
app.get('/items', (req, res) => {
  let sql = "SELECT i.id, b.name AS brand_name, m.name AS model_name, c.name AS category_name, q.name AS quality_name, i.quantity, i.buyPrice, i.priceOne, i.display_order, i.changingId, i.SKU, i.boxId, i.disable, i.noExcel, i.discription, c.circle_ball AS ball FROM items i JOIN brand b ON i.brand = b.id JOIN model m ON i.model = m.id JOIN category c ON i.category = c.id JOIN quality q ON i.quality = q.id ORDER BY i.display_order"
  db.query(sql, (err, results) => {
    if (err) {
      console.error('Error fetching items:', err);
      res.status(500).send(err);
      return;
    }
    res.json(results);
  });
});

app.get('/items-changingId/:id', async (req, res) => {
  let updatedChangingIdVal = req.query.updatedChangingIdVal;
  if (updatedChangingIdVal === 'null') updatedChangingIdVal = null;
  const id = req.params.id;
  const updatedField = req.query.updatedField;
  const updatedprice = req.query.updatedprice;
  const itemChanging = req.query.itemChanging;
  db.query(`UPDATE items SET ${updatedField} = ? WHERE id = ?`, [updatedChangingIdVal, id], (err) => {
    if (err) { console.error(err); return res.status(500); }
    if (updatedField === 'changingId') {
      if (updatedChangingIdVal === null) return res.json({ success: true })
      const sql = `SELECT * FROM items WHERE id != ? AND changingId = ? LIMIT 1`;
      db.query(sql, [id, updatedChangingIdVal], (err, item) => {
        if (err) { console.error(err); return res.status(500); }
        if (item.length === 0) return res.json({ success: true })
        const updatPriceOne0 = item[0].priceOne0;
        const updatPriceTwo = item[0].priceTwo;
        const updatPriceThree = item[0].priceThree;
        const updatPriceOne = item[0].priceOne;
        const updatPriceFive = item[0].priceFive;
        const updatPriceSix = item[0].priceSix;
        const updatPriceSevin = item[0].priceSevin;
        const sql = `Update items SET
      priceOne0 = ?,
      priceTwo = ?,
      priceThree = ?,
      priceOne = ?,
      priceFive = ?,
      priceSix = ?,
      priceSevin = ?
      WHERE id = ?`;
        const values = [updatPriceOne0, updatPriceTwo, updatPriceThree, updatPriceOne, updatPriceFive, updatPriceSix, updatPriceSevin, id]
        db.query(sql, values, (err, result) => {
          if (err) { console.error(err); return res.status(500); }
          res.json({ success: true, updatPrice: values })
        })
      })
    } else if (updatedField !== 'buyPrice') {
      const price = req.query.price;
      const sql = `UPDATE items SET ${price} = ? WHERE id != ? AND changingId = ?`;
      db.query(sql, [updatedprice, id, itemChanging], (err) => {
        if (err) { console.error(err); return res.status(500) }
        res.json({ success: true })
      })
    } else if (updatedField === 'buyPrice') {
      const sql = `UPDATE items SET buyPrice = ? WHERE id != ? AND buy_price_id = ?`;
      db.query(sql, [updatedprice, id, itemChanging], (err) => {
        if (err) { console.error(err); return res.status(500) }
        res.json({ success: true })
      })
    }
  })

  await dbQuery('UPDATE app_settings SET is_items_updated = 1 WHERE id = 1;');
});

app.get('/update-same-ids/:id', (req, res) => {
  const id = req.params.id;
  const column = req.query.column;
  let updaVal = req.query.updaVal;
  if (column === 'same-buyPrice' && updaVal !== '0') {
    const sql = `SELECT buyPrice FROM items WHERE buy_price_id = ?
    LIMIT 1`;
    db.query(sql, [updaVal], (err, item) => {
      if (err) { console.error(err); return res.status(500) }
      item = item[0];
      if (item) {
        const tarBuyPrice = item.buyPrice;
        const sql = `UPDATE items SET buyPrice = ? WHERE id = ?`;
        db.query(sql, [tarBuyPrice, id], (err) => {
          if (err) { console.error(err); return res.status(500) }
          res.json({ buyPrice: tarBuyPrice })
        })
      } else res.json({ success: true })
    })
  } else res.json({ success: true });
  if (updaVal === '0') updaVal = null;

  let colUpdated = 'buy_price_id';
  if (column === 'universal') colUpdated = 'universal_id';
  const sql2 = `UPDATE items SET ${colUpdated} = ? WHERE id = ?`;
  db.query(sql2, [updaVal, id], (err) => {
    if (err) { console.error(err); return res.status(500) }
    // No need to wait it
  })
})

// Fetch all items with filtering
app.get('/itemsFilter', (req, res) => {
  let limit = parseInt(req.query.limit, 10) || 70; // default to 1000000 if not provided
  const search = req.query.search || '';
  let searchTerms = search.toLocaleLowerCase().split(' ');
  const brandDivVal = req.query.brandDivVal === 'Select brand..' ? '' : req.query.brandDivVal;
  const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');
  let sql = `
  SELECT
    i.id,
    b.name AS brand_name,
    m.name AS model_name,
    c.name AS category_name,
    q.name AS quality_name,
    cl.name AS color_name,
    i.quantity,
    i.buyPrice,
    i.priceOne,
    i.display_order,
    i.changingId,
    i.img_url AS img,
    i.SKU,
    i.boxId,
    i.disable,
    i.noExcel,
    i.discription,
    c.circle_ball AS ball,
    i.jard,
    i.jard_stock
  FROM items i
    JOIN brand b ON i.brand = b.id
    JOIN model m ON i.model = m.id
    JOIN category c ON i.category = c.id
    JOIN quality q ON i.quality = q.id
    JOIN color cl ON i.color = cl.id
  WHERE 1=1 `;
  const values = [];

  if (searchTerms.includes('stock')) {
    searchTerms = searchTerms.filter(item => item !== 'stock');
    sql += ` AND (i.jard_stock IS NOT NULL AND i.jard_stock != 0)`;
  };

  for (const term of searchTerms) {
    sql += `
    AND (
      LOWER(b.name) LIKE ? OR
      LOWER(m.name) LIKE ? OR
      LOWER(c.name) LIKE ? OR
      LOWER(q.name) LIKE ? OR
      LOWER(cl.name) LIKE ? OR
      LOWER(i.SKU) LIKE ? OR
      LOWER(i.boxId) LIKE ? OR
      LOWER(i.discription) LIKE ?
    )
    `
    const wildcardTerm = `%${term}%`;
    values.push(wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm)
  }

  if (brandDivVal) {
    sql += ` AND b.name = ?`;
    values.push(brandDivVal)
  }
  if (categoryDivVal) {
    sql += ` AND c.name = ?`;
    values.push(categoryDivVal)
  }

  sql += ` ORDER BY i.display_order ASC LIMIT ?;`;
  values.push(limit);

  db.query(sql, values, (err, results) => {
    if (err) {
      console.error('Error fetching items:', err);
      res.status(500).send(err);
      return;
    }
    res.json(results);
  });
});

// Fetch all items with filtering
app.get('/itemsFilter-andStock', async (req, res) => {
  const limit = Number(req.query.limit) || 50;
  const search = `%${req.query.search || ''}%`;
  const searchTerms = search.toLocaleLowerCase().split(' ');
  const brandDivVal = req.query.brandDivVal === 'Select brand..' ? '' : req.query.brandDivVal;
  const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');
  const priceType = req.query.priceType;
  const zero = req.query.zero;
  const samePrice = req.query.samePrice === 'true';
  const isPrinIts = req.query.isPrinIts === 'true';
  const isDisabl = req.query.isDisabl === 'true';

  let sql = `
  SELECT
    i.id,
    b.name AS brand_name,
    m.name AS model_name,
    c.name AS category_name,
    q.name AS quality_name,
    cl.name AS color_name,
    i.quantity,
    i.buyPrice,
    i.priceOne0,
    i.priceTwo,
    i.priceThree,
    i.priceOne,
    i.priceFive,
    i.priceSix,
    i.priceSevin,
    i.display_order,
    i.changingId,
    i.buy_price_id,
    i.universal_id,
    i.SKU,
    i.boxId,
    i.disable,
    i.noExcel,
    i.discription
  FROM items i
    lEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN model m ON i.model = m.id
    LEFT JOIN category c ON i.category = c.id
    LEFT JOIN quality q ON i.quality = q.id
    LEFT JOIN color cl ON i.color = cl.id
  WHERE 1=1 `;
  const values = [];
  if (searchTerms[0] !== '%%' && !samePrice) {
    sql += 'AND ('
    sql += searchTerms.map(() => 'i.fullName LIKE ?').join(' AND ');
    values.push(...searchTerms.map(term => `%${term}%`));
    sql += `
      OR i.id LIKE ?
      OR i.universal_id LIKE ?
    `;
    sql += ')'
    values.push(`${search}`, `${search}`);
  } else if (searchTerms[0] !== '%%' && samePrice) {
    sql += ` AND i.changingId = ?`;
    values.push(`${req.query.search}`);
  }
  if (samePrice) sql += `AND (i.noExcel = 'checked')`;

  if (!isPrinIts) sql += ` AND (i.noExcel != 'checked' OR i.noExcel IS NULL)`;
  if (!isDisabl) sql += ` AND (i.disable != 'checked' OR i.disable IS NULL) `;

  if (brandDivVal) { sql += `AND b.name = ?`; values.push(brandDivVal) }
  if (categoryDivVal) { sql += `AND c.name = ?`; values.push(categoryDivVal) }
  const equal = `${zero === 'false' ? '=' : zero === 'blue' ? '!=' : ''}`;
  if (priceType && zero !== 'green') { sql += `AND ${priceType} ${equal} 0` }
  sql += ` ORDER BY i.display_order ASC LIMIT ?;`;
  values.push(limit);

  const filtItems = await dbQuery(sql, values);

  let filtItemsIds = filtItems.map(i => i.id);
  if (filtItemsIds.length === 0) filtItemsIds = -1;

  const stockItems = await dbQuery(`SELECT itemId, quantity, inv_id FROM stockitems WHERE itemId IN (${filtItemsIds})`);

  let stockInvIds = stockItems.map(i => i.inv_id);
  if (stockInvIds.length === 0) stockInvIds = -1;
  const SelSql = `
  SELECT
    id,
    DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
    sku,
    invStatus,
    remark
  FROM stockentinvs
  WHERE id IN (${stockInvIds}) AND invStatus = 'Pending'
  `;

  const stockInvs = await dbQuery(SelSql);

  stockInvs.forEach(inv => {
    inv.items = stockItems.filter(i => i.inv_id === inv.id);
  })
  const profits = await dbQuery('SELECT * FROM profits');

  let totalRealBuyPrice = 0;
  const realBuyPrice = true;
  if (realBuyPrice) {
    const tarStockInvs = await dbQuery(`
      SELECT lastQuantity, buyPrice
      FROM stockitems st
      JOIN stockentinvs s ON s.id = st.inv_id
      WHERE st.itemId IN (${filtItemsIds}) AND invStatus != 'Pending' AND lastQuantity != 0
      order by st.id desc`
    );
    tarStockInvs.forEach(i => totalRealBuyPrice += i.lastQuantity * Number(i.buyPrice));
  }
  res.json({ filtItems, stockInvs, profits, totalRealBuyPrice });
});

app.post('/items-filterToo', (req, res) => {
  const tarId = req.query.tarId;
  const isAddByHighl = req.query.isAddByHighl === 'true';
  db.query('SELECT brand, category, quality, color, display_order FROM items WHERE id = ?', [tarId], (err, item) => {
    if (err) { console.error(err); return res.status(500); }
    const targItem = item[0];
    const brandId = targItem?.brand || 0;
    const categoryId = targItem?.category || 0;
    const qualityId = targItem?.quality || 0;
    const colorId = targItem?.color || 0;
    const newOrder = isAddByHighl ? (Number(targItem.display_order) + 0.1) : ((Number(targItem?.display_order) - 0.1) || 1000000);
    const sql = 'INSERT INTO items (brand, model, category, quality, color, quantity, buyPrice, priceOne, display_order) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)';
    const values = [brandId, 0, categoryId, qualityId, colorId, 0, 0, 0, newOrder];
    db.query(sql, values, (err, addedItem) => {
      if (err) { console.error(err); return res.status(500); }

      let limit = parseInt(req.query.limit, 10) || 70; // default to 1000000 if not provided
      const search = `%${req.query.search || ''}%`;
      const searchTerms = search.toLocaleLowerCase().split(' ');
      const brandDivVal = req.query.brandDivVal === 'Select brand..' ? '' : req.query.brandDivVal;
      const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');
      let sql = `SELECT
    i.id,
    b.name AS brand_name,
    m.name AS model_name,
    c.name AS category_name,
    q.name AS quality_name,
    cl.name AS color_name,
    i.quantity,
    i.buyPrice,
    i.priceOne0,
    i.priceTwo,
    i.priceThree,
    i.priceOne,
    i.priceFive,
    i.priceSix,
    i.priceSevin,
    i.display_order,
    i.changingId,
    i.buy_price_id,
    i.universal_id,
    i.SKU,
    i.boxId,
    i.disable,
    i.noExcel,
    i.discription,
    c.circle_ball AS ball
    FROM items i
    JOIN brand b ON i.brand = b.id
    JOIN model m ON i.model = m.id
    JOIN category c ON i.category = c.id
    JOIN quality q ON i.quality = q.id
    JOIN color cl ON i.color = cl.id
    WHERE 1=1
    `;
      const values = [];
      for (const term of searchTerms) {
        sql += `
    AND (
    LOWER(b.name) LIKE ? OR
    LOWER(m.name) LIKE ? OR
    LOWER(c.name) LIKE ? OR
    LOWER(q.name) LIKE ? OR
    LOWER(cl.name) LIKE ? OR
    LOWER(i.SKU) LIKE ? OR
    LOWER(i.boxId) LIKE ? OR
    LOWER(i.discription) LIKE ?
    )
    `
        const wildcardTerm = `%${term}%`;
        values.push(wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm)
      }

      if (brandDivVal) {
        sql += `AND b.name = ?`;
        values.push(brandDivVal)
      }
      if (categoryDivVal) {
        sql += `AND c.name = ?`;
        values.push(categoryDivVal)
      }

      sql += ` ORDER BY i.display_order ASC LIMIT ?; SELECT id FROM items ORDER BY display_order`;
      values.push(limit);

      db.query(sql, values, (err, filtItems) => {
        if (err) {
          console.error('Error fetching items:', err);
          res.status(500).send(err);
          return;
        }
        const allItems = filtItems[1];
        let orderNum = 1;
        const cases = allItems.map(item => {
          const str = `WHEN ${item.id} THEN ${orderNum}`;
          orderNum += 1;
          return str;
        }).join(' ');
        const ids = allItems.map(item => item.id);
        const sql = `UPDATE items SET display_order = CASE id ${cases} END WHERE id IN (${ids.join(',')})`;
        db.query(sql, (err) => {
          if (err) { console.error(err); return res.status(500); }
          res.json({ filtItems: filtItems[0], addedId: addedItem.insertId });
        })
      });
    })
  })
});

// Fetch all items with filtering
app.get('/itemsFilter2', (req, res) => {
  let limit = parseInt(req.query.limit, 10) || 70; // default to 70 if not provided
  const search = `${req.query.search || ''}`;
  const brandDivVal = req.query.brandDivVal === 'Select brand..' ? '' : req.query.brandDivVal;
  const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');
  let sql = `SELECT
  i.id,
  b.name AS brand_name,
  m.name AS model_name,
  c.name AS category_name,
  q.name AS quality_name,
  cl.name AS color_name,
  i.quantity,
  i.buyPrice,
  i.priceOne,
  i.display_order,
  i.changingId,
  i.SKU,
  i.boxId,
  i.disable,
  i.noExcel,
  i.discription,
  c.circle_ball AS ball
  FROM items i
  JOIN brand b ON i.brand = b.id
  JOIN model m ON i.model = m.id
  JOIN category c ON i.category = c.id
  JOIN quality q ON i.quality = q.id
  JOIN color cl ON i.color = cl.id
  WHERE 1=1`;
  const values = [];
  if (search !== '') {
    const searchTerms = search.toLocaleLowerCase().split(' ');
    for (const term of searchTerms) {
      sql += ` AND i.fullName LIKE ?
    `
      values.push(`%${term}%`)
    }
  }

  if (brandDivVal) {
    sql += `AND b.name = ?`;
    values.push(brandDivVal)
  }
  if (categoryDivVal) {
    sql += `AND c.name = ?`;
    values.push(categoryDivVal)
  }

  sql += ` ORDER BY i.display_order ASC LIMIT ?;`;
  values.push(limit);

  db.query(sql, values, (err, filtItems) => {
    if (err) {
      console.error('Error fetching items:', err);
      res.status(500).send(err);
      return;
    }
    const sql = "SELECT i.id, b.name AS brand_name, m.name AS model_name, c.name AS category_name, q.name AS quality_name, i.quantity, i.buyPrice, i.priceOne, i.display_order, i.changingId, i.SKU, i.boxId, i.disable, i.noExcel, i.discription, c.circle_ball AS ball FROM items i JOIN brand b ON i.brand = b.id JOIN model m ON i.model = m.id JOIN category c ON i.category = c.id JOIN quality q ON i.quality = q.id ORDER BY i.display_order"
    res.json({ filtItems });
  });
});

const posInvQuery = `
 SELECT posinvoices.id,
    DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    posinvoices.items,
    customers.name AS customer_name,
    deliveries.name AS delivery_name,
    workers.name AS worker_name,
    posinvoices.total,
    posinvoices.discount,
    posinvoices.netTotal,
    posinvoices.note,
    posinvoices.invStatus,
    posinvoices.totalQuantity,
    posinvoices.customerId,
    posinvoices.delFee,
    posinvoices.deliveryId,
    posinvoices.workerId,
    posinvoices.orders,
    posinvoices.priceLevel,
    posinvoices.computerName,
    posinvoices.itemIds,
    JSON_ARRAYAGG(JSON_OBJECT(
    'inv_id', positems.pos_id,
    'itemId', positems.itemId,
    'quantity', positems.quantity,
    'sellPrice', positems.sellPrice,
    'targstockinvs', (
    SELECT JSON_ARRAYAGG(
    JSON_OBJECT(
    'quantity', targstockinvs.quantity,
    'stockInv_id', targstockinvs.stockInv_id,
    'buyPrice', stockitems.buyPrice
    )
    )
    FROM targstockinvs
    LEFT JOIN stockitems
    ON stockitems.inv_id = targstockinvs.stockInv_id
    AND stockitems.itemId = targstockinvs.itemId
    WHERE targstockinvs.pos_id = positems.pos_id
    AND targstockinvs.itemId = positems.itemId
    ),
    'sku', items.SKU,
    'boxId', items.boxId,
    'existQnt', items.quantity,
    'discrip', items.discription,
    'name', CONCAT(brand.name, ' ', model.name, ' ', cl.name, ' ', category.name, ' ', quality.name),
    'fullName', items.fullName
    )) AS posItems
  FROM posinvoices
  JOIN customers ON customers.id = posinvoices.customerId
  LEFT JOIN deliveries ON deliveries.id = posinvoices.deliveryId
  LEFT JOIN workers ON workers.id = posinvoices.workerId
  LEFT JOIN positems ON positems.pos_id = posinvoices.id
  LEFT JOIN items ON items.id = positems.itemId
  LEFT JOIN brand ON brand.id = items.brand
  LEFT JOIN model ON model.id = items.model
  LEFT JOIN category ON category.id = items.category
  LEFT JOIN quality ON quality.id = items.quality
  LEFT JOIN color cl ON cl.id = items.color
  WHERE posinvoices.id = ?
`
// Fetch all items with filtering with extra function and queries and alos updating
app.get('/itemsFilter-extra', (req, res) => {
  const currInvId = req.query.currInvId;
  let limit = parseInt(req.query.limit, 10) || 70;
  const search = `${req.query.search || ''}`;
  const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');

  const byModel = req.query.byModel === 'true';
  let sql =
    `SELECT
    i.id,
    b.name AS brand_name,
    m.name AS model_name,
    c.name AS category_name,
    q.name AS quality_name,
    cl.name AS color_name,
    i.quantity,
    i.buyPrice,
    i.priceOne0,
    i.priceTwo,
    i.priceThree,
    i.priceOne,
    i.priceFive,
    i.priceSix,
    i.priceSevin,
    i.display_order,
    i.changingId,
    i.universal_id,
    i.SKU,
    i.boxId,
    i.disable,
    i.noExcel,
    i.img_url,
    i.discription,
    c.circle_ball AS ball
  FROM items i
    JOIN brand b ON i.brand = b.id
    JOIN model m ON i.model = m.id
    JOIN category c ON i.category = c.id
    JOIN quality q ON i.quality = q.id
    JOIN color cl ON i.color = cl.id
  WHERE 1=1
  `;
  const values = [];
  if (search !== '' && !byModel) {
    const searchTerms = search.toLocaleLowerCase().split(' ');
    for (const term of searchTerms) {
      sql += `
      AND (i.fullName LIKE ?
      OR i.id LIKE ?)
    `
      values.push(`%${term}%`, `%${term}%`)
    }
  } else if (search !== '' && byModel) {
    sql += `
      AND m.name = ?
    `;
    values.push(`${search}`)
  }

  if (categoryDivVal) {
    sql += ` AND c.name = ?`;
    values.push(categoryDivVal)
  }

  sql += ` ORDER BY i.display_order ASC LIMIT ?;`;
  values.push(limit);
  db.query(sql, values, (err, filteredItems) => {
    if (err) { console.error('Error fetching items:', err); return res.status(500).send(err); }
    let filItemIds = filteredItems.map(i => i.id);
    if (filItemIds.length === 0) filItemIds.push(-1)
    const sql = `
    SELECT st.itemId, st.quantity FROM stockitems st
    JOIN stockentinvs stInv ON stInv.id = st.inv_id
    WHERE stInv.invStatus = 'Pending' AND st.itemId IN (${filItemIds});
    `;
    db.query(sql, (err, stockItems) => {
      if (err) { console.error(err); return res.status(500); }
      db.query('SELECT id, name FROM workers WHERE id != 4 ORDER BY dis_order', (err, workers) => {
        if (err) { console.error(err); return res.status(500); }
        db.query('SELECT * FROM profits', (err, profits) => {
          if (err) { console.error(err); res.status(500); }
          db.query('SELECT customerId FROM posinvoices WHERE id = ? LIMIT 1', [currInvId], (err, custId) => {
            if (err) { console.error(err); res.status(500) }
            const customerId = custId[0]?.customerId || 1;
            db.query('SELECT id, amount, invoiceNum, customer_id, note, oldAmount FROM loans WHERE customer_id = ?', [customerId || 1], (err, loans) => {
              if (err) { console.error(err); res.status(500) }

              // send universal items
              let univerIds = filteredItems.filter(i => i.universal_id).
                reduce((acc, obj) => {
                  if (!acc.some(i => i.universal_id === obj.universal_id)) acc.push(obj);
                  return acc;
                }, []).map(i => i.universal_id);
              if (univerIds.length === 0) univerIds = -1;

              const sql = `
                SELECT
                i.id,
                m.name AS model_name
                FROM items i
                LEFT JOIN model m ON m.id = i.model
                WHERE i.id IN (${univerIds})
              `;
              db.query(sql, (err, uniItems) => {
                if (err) { console.error(err); res.status(500) }

                if (currInvId) { // Which means if it's an invoice edit.
                  const sql = `
                  SELECT
                  po.id,
                  po.customerId,
                  po.deliveryId,
                  po.workerId,
                  DATE_FORMAT(po.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
                  JSON_ARRAY() AS posItems,
                  po.invStatus,
                  po.total,
                  po.discount,
                  po.netTotal,
                  po.totalQuantity,
                  cu.name AS customer_name,
                  de.name AS delivery_name,
                  po.note,
                  po.priceLevel
                  FROM posinvoices po
                  JOIN customers cu ON cu.id = po.customerId
                  JOIN deliveries de ON de.id = po.deliveryId
                  WHERE po.id = ?`
                  db.query(sql, [currInvId], (err, posInvoice) => {
                    if (err) { console.error(err); res.status(500) }
                    const sql = `
                      SELECT
                      pi.itemId,
                      pi.quantity,
                      pi.sellPrice,
                      CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS name,
                      i.boxId,
                      i.sku,
                      i.buyPrice,
                      i.priceOne0,
                      i.priceTwo,
                      i.priceThree,
                      i.priceOne,
                      i.priceFive,
                      i.priceSix,
                      i.priceSevin
                      FROM positems pi
                      JOIN items i ON i.id = pi.itemId
                      JOIN brand b ON b.id = i.brand
                      JOIN model m ON m.id = i.model
                      JOIN category c ON c.id = i.category
                      JOIN quality q ON q.id = i.quality
                      JOIN color cl ON cl.id = i.color
                      WHERE pi.pos_id = ?
                    `
                    db.query(sql, [currInvId], (err, posItems) => {
                      if (err) { console.error(err); res.status(500) }
                      if (posInvoice[0]) posInvoice[0].posItems = posItems;
                      const sql = `
                        SELECT
                        trSt.itemId,
                        trSt.quantity,
                        trSt.stockInv_id,
                        stIt.buyPrice
                        FROM targstockinvs trSt
                        JOIN stockitems stIt ON
                        stIt.inv_id = trSt.stockInv_id
                        AND stIt.itemId = trSt.itemId
                        WHERE pos_id = ?
                      `;
                      db.query(sql, [currInvId], (err, tarStInvs) => {
                        if (err) { console.error(err); res.status(500); }
                        posItems.forEach(i => {
                          const tarSt = tarStInvs.filter(inv => i.itemId === inv.itemId);
                          i.tarStInvs = tarSt;
                        })
                        res.json({
                          items: filteredItems,
                          uniItems,
                          stockItems,
                          workers,
                          posInvoice: posInvoice[0],
                          profits,
                          loans
                        });
                      })
                    })
                  })
                } else {
                  res.json({
                    items: filteredItems,
                    uniItems,
                    stockItems,
                    workers,
                    profits,
                    loans
                  });
                }
              })
            })
          })
        })
      })
    })
  });
});

// Just get current item quantity
app.get('/get-item-qnt/:id', async (req, res) => {
  const rows = await dbQuery('SELECT quantity FROM items WHERE id=?', [req.params.id]);
  res.json(rows[0]); // safe even if query fails
});

// Fetch an item by ID
app.get('/items/:id', (req, res) => {
  const itemId = req.params.id;
  const sql = 'SELECT i.id, b.name AS brand_name, b.id AS brand_id, m.name AS model_name, m.id AS model_id, c.name AS category_name, c.id AS category_id, q.name AS quality_name, q.id AS quality_id, i.quantity, i.buyPrice, i.priceOne, i.disable, i.noExcel, i.discription, i.SKU, i.boxId FROM items i JOIN brand b ON i.brand = b.id JOIN model m ON i.model = m.id JOIN category c ON i.category = c.id JOIN quality q ON i.quality = q.id WHERE i.id  = ?';
  db.query(sql, [itemId], (err, result) => {
    if (err) {
      console.error('Error fetching target item', err)
      return res.status(500).json({ error: 'Database error' });
    }
    if (result.length === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.json(result[0]);
  });
});

// Fetch an item by ID
app.get('/items-andChecktheBox/:id', (req, res) => {
  const itemId = req.params.id;
  const sql = 'SELECT i.id, b.name AS brand_name, b.id AS brand_id, m.name AS model_name, m.id AS model_id, c.name AS category_name, c.id AS category_id, q.name AS quality_name, q.id AS quality_id, i.quantity, i.buyPrice, i.priceOne, i.disable, i.noExcel, i.discription, i.SKU, i.boxId FROM items i JOIN brand b ON i.brand = b.id JOIN model m ON i.model = m.id JOIN category c ON i.category = c.id JOIN quality q ON i.quality = q.id WHERE i.id  = ?';
  db.query(sql, [itemId], (err, targItem) => {
    const item = targItem[0];
    const updatedField = req.query.updatedField;
    const updatedValue = item[updatedField] === 'checked' ? 'No' : 'checked'
    if (err) { console.error('Error fetching target item', err); return res.status(500).json({ error: 'Database error' }); }
    db.query(`UPDATE items SET ${updatedField} = ? WHERE id = ?`, [updatedValue, itemId], (err) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ success: true });
    })
  });
});

// Fetch different items once through posting from frontend
app.post('/items/batch', async (req, res) => {
  const ids = req.body; // expecting [1, 2, 3, ...]
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: "Invalid ID array" });
  }
  const sql = `SELECT id, quantity FROM items WHERE id IN (${ids.join(',')})`;
  db.query(sql, (err, rows) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(rows); // ✅ rows = array of items
  });

});

// Fetch different items once through posting from frontend and updating
app.post('/items-and-updateStock/batch', async (req, res) => {
  const items = req.body.items;
  const ids = items.map(item => item.id);
  const invId = req.query.invId;

  const conn = await db.promise().getConnection();

  try {
    await conn.beginTransaction();

    const [currentInv] = await conn.query('SELECT * FROM stockentinvs WHERE id = ? FOR UPDATE', [invId]);
    if (currentInv[0].invStatus !== 'Pending') {
      await conn.rollback();
      conn.release();
      return res.json({ currentInv: currentInv[0] });
    }

    await conn.query(`UPDATE stockentinvs SET invStatus = 'Submitted' WHERE id = ?`, [invId]);

    await conn.query(`SELECT id FROM items WHERE id IN (${ids.join(',')}) FOR UPDATE`); // Just for Lock

    const quantityCases = items.map(i => `WHEN ${i.id} THEN quantity + ${i.quantity}`).join(' ');
    const updateItemQntSql = `
      UPDATE items set quantity = CASE id
      ${quantityCases} END WHERE id IN (${ids})
    `;
    await conn.query(updateItemQntSql);

    const getInvoiceSql = `DELETE FROM stockitems WHERE inv_id = ?`;
    await conn.query(getInvoiceSql, [invId]);

    const newStockItems = items;
    const values = [];
    const placeHols = newStockItems.map(i => `(?, ?, ?, ?, ?)`).join(', ');
    for (const i of newStockItems) values.push(invId, i.id, i.quantity, i.quantity, i.buyPrice);
    const sql = `INSERT INTO stockitems (inv_id, itemId, quantity, lastQuantity, buyPrice) VALUES ${placeHols}`;
    await conn.query(sql, values);

    if (req.body.checkboxInp) {
      const ids = items.map(item => item.id);
      const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
      const sql = `
        UPDATE items
        SET buyPrice = CASE id
        ${priceCases}
        END
        WHERE id IN (${ids.join(',')})
      `;
      await conn.query(sql);

      const sql12 = `
        SELECT buy_price_id, buyPrice FROM items
        WHERE id IN (${ids.join(', ')})
          AND (buy_price_id IS NOT NULL
          AND buy_price_id != 0)
      `;
      const [its] = await conn.query(sql12);

      const priCss = its.map(i => `WHEN ${i.buy_price_id} THEN ${i.buyPrice}`).join(' ');
      const ids2 = its.map(i => i.buy_price_id);
      if (ids2 > 0) {
        const sql22 = `
          UPDATE items
          SET buyPrice = CASE buy_price_id
          ${priCss} END
          WHERE buy_price_id IN (${ids2.join(', ')})
        `;
        await conn.query(sql22);
      }
    }

    const { wor } = req.query;
    let extra = '';
    if (req.body.checkboxInp) extra = 'ChangedBuyPr';
    const tarStIts = await dbQuery('SELECT quantity, buyPrice FROM stockitems  WHERE inv_id = ?', [invId]);
    let amount = 0;
    tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));

    const befDelStockInv = (await dbQuery('SELECT DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS stoDate, sku FROM stockentinvs WHERE id = ?', [invId]))[0];

    await dbQuery('UPDATE reports SET amount = 0 WHERE subId = ? AND action =?', [invId, 'Saved Stock Updated']);
    await addReport(
      'Stock Submitted',
      `${currentInv[0].invStatus},${Number(amount)},${befDelStockInv.stoDate},${befDelStockInv.sku}`,
      extra, wor, invId, null, amount, null);

    await conn.commit();
    res.json({ success: true, currentInv: currentInv[0] });
  } catch (err) {
    await conn.rollback();
    console.error(err);
  } finally {
    conn.release();
  }
});

// Do everything for selling(paying) (an) item(s)
app.post('/items/pay-old', async (req, res) => {
  const paidItems = req.body.paidItems;
  const ids = paidItems.map(item => item.id);
  const isInvoiceedit = req.body.isInvoiceedit;
  const invCheckbox = req.body.invCheckbox;

  const checkItemSql = `SELECT id, quantity FROM items WHERE id IN (${ids.join(',')})`;
  db.query(checkItemSql, (err, rows) => {
    if (err) { console.error(err); return res.status(500).json({ error: 'Database error' }) }

    let name;
    const insufficiQnt = paidItems.some(i => {
      name = i.name;
      const dbItemQnt = rows.find(item => item.id === i.id).quantity;
      return dbItemQnt < i.sellQnt;
    })
    if (insufficiQnt) return res.json({ success: false, itemName: name });

    if (!invCheckbox) res.json({ success: true });

    const sql = 'SELECT delFee FROM customers WHERE id = ?';
    db.query(sql, [paidItems[0].custId], async (err, customer) => {
      if (err) { console.error(err); return res.status(500) }

      let newDate;
      if (isInvoiceedit) {
        const sql = 'SELECT DATE_FORMAT(newDate, "%Y-%m-%d, %H:%i:%s") AS newDate FROM posinvoices WHERE id = ?';
        const dbNewDate = await queryAsyncNeed(sql, [req.body.invoiceNum]);
        newDate = dbNewDate[0].newDate;
      } else newDate = req.body.newDate;

      const { customerId, deliveryId, workerId, orders, total, discount, netTotal,
        invStatus, totalQuantity, note, priceLevel, computerName, itemIds }
        = req.body.posInvoiceData;
      const delFee = customer[0].delFee;

      const sql2 = `
      INSERT INTO posinvoices (
        newDate, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal,
        invStatus, totalQuantity, note, priceLevel, computerName, itemIds
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      db.query(sql2, [newDate, customerId, delFee, deliveryId, workerId,
        orders, total, discount, netTotal, invStatus, totalQuantity,
        note, priceLevel, computerName, itemIds], (err, addedInvoice) => {
          if (err) { console.error('Error adding the pos invoice:', err); return res.status(500) }

          const addedInvNum = addedInvoice.insertId;
          handleLoanAndFetch(req, addedInvNum, res, invCheckbox);

          let paItIds = paidItems.map(i => i.id);
          const sql = `
          SELECT
            entInv.invStatus,
            stIt.id,
            stIt.inv_id,
            stIt.itemId,
            stIt.quantity,
            stIt.lastQuantity,
            stIt.buyPrice
          FROM stockitems AS stIt
          LEFT JOIN stockentinvs AS entInv ON stIt.inv_id  = entInv.id
          WHERE
            stIt.lastQuantity != 0 AND
            entInv.invStatus != 'Pending' AND
            stIt.itemId IN (${paItIds})
        `;

          db.query(sql, async (err, stItems) => {
            if (err) { console.error(err); return res.status(500) }
            if (stItems.length === 0) return res.json({ problem: 'There shouid be an error' })

            // let remainingQuantity;
            const itemPosDet = [];
            firstLoop: for (const item of paidItems) {
              const id = item.id;
              const qnt = item.sellQnt;
              const sellPri = Number(item.sellPri);

              let remainingQuantity = qnt;
              itemPosDet.push({ itemId: id, posQnt: qnt, sellPri, itemStInvs: [] });
              const tarStItems = stItems.filter(i => i.itemId === id); // For each item
              secondLoop: for (const i of tarStItems) {
                if (!i) continue;

                const targIt = itemPosDet?.find(obj => obj.itemId === id);
                if (i.lastQuantity >= remainingQuantity) {
                  i.lastQuantity -= remainingQuantity;
                  if (targIt) targIt.itemStInvs.push({
                    itemId: id,
                    stInvs: i.inv_id,
                    stQnt: remainingQuantity
                  })
                  const sql = 'UPDATE stockitems SET lastQuantity = ? WHERE id = ?';
                  db.query(sql, [i.lastQuantity, i.id], (err) => {
                    if (err) { console.error(err); return res.status(500) }
                  })
                  remainingQuantity = 0;
                } else {
                  remainingQuantity -= i.lastQuantity;
                  if (targIt) targIt.itemStInvs.push({
                    itemId: id,
                    stInvs: i.inv_id,
                    stQnt: i.lastQuantity
                  })
                  const sql = 'UPDATE stockitems SET lastQuantity = ? WHERE id = ?';
                  db.query(sql, [0, i.id], (err) => {
                    if (err) { console.error(err); return res.status(500); }
                  });
                }
                if (remainingQuantity === 0) { break secondLoop };
              }
            }

            const placeHols = itemPosDet.map(i => '(?, ?, ?, ?)').join(', ');
            const values = itemPosDet.map(i => [addedInvNum, i.itemId, i.posQnt, i.sellPri]).flat();
            const sql = `INSERT INTO positems (pos_id, itemId, quantity, sellPrice) VALUES ${placeHols};`
            db.query(sql, values, (err) => {
              if (err) { console.error(err); return res.status(500) }
            });

            const itemStockInvoices = itemPosDet.some(i => i.itemStInvs.length !== 0);
            if (itemStockInvoices) {
              let placeHols2 = [];
              itemPosDet.forEach(i => {
                i.itemStInvs.forEach(it => placeHols2.push(`(?, ?, ?, ?)`));
              });

              let values2 = [];
              itemPosDet.forEach(i => { i.itemStInvs.forEach(i => values2.push(addedInvNum, i.itemId, i.stQnt, i.stInvs)) });
              const sql2 = `INSERT INTO targstockinvs (pos_id, itemId, quantity, stockInv_id) VALUES ${placeHols2.join(', ')};`;
              db.query(sql2, values2, (err) => {
                if (err) { console.error(err); return res.status(500) }
              })
            }
          })
        })
    })

    const updatedQnts = rows.map(i => {
      const id = i.id;
      const itemDbQnt = Number(i.quantity);
      const sellQnt = Number(paidItems.find(item => item.id === id).sellQnt);
      const updatedQnt = itemDbQnt - sellQnt;
      return { id: id, updatedQnt: updatedQnt }
    });

    const ids = updatedQnts.map(i => i.id);
    const cases = updatedQnts.map(i => `WHEN ${i.id} THEN ${i.updatedQnt}`).join(' ');
    const updateQntSql = `UPDATE items set quantity = CASE id ${cases} END WHERE id IN (${ids.join(',')})`;
    db.query(updateQntSql, (err) => {
      if (err) { console.error(err); return res.status(500) }
    });
  });
});

app.post('/items/pay', async (req, res) => {
  const paidItems = req.body.paidItems;
  // const ids = paidItems.map(i => i.id);
  const isInvoiceedit = req.body.isInvoiceedit;
  const invCheckbox = req.body.invCheckbox;


  const connection = await db.promise().getConnection();
  try {
    await connection.beginTransaction();

    const ids = paidItems.map(i => i.id).sort((a, b) => a - b);
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await connection.query(
      `SELECT id, quantity FROM items WHERE id IN (${placeholders}) FOR UPDATE`,
      ids
    );

    let insufficientItem = null;
    for (const item of paidItems) {
      const dbItem = rows.find(r => r.id === item.id);
      if (!dbItem || dbItem.quantity < item.sellQnt) {
        insufficientItem = item.name;
        break;
      }
    }
    if (insufficientItem) {
      await connection.rollback();
      return res.json({ success: false, itemName: insufficientItem });
    }

    const [customer] = await connection.query(
      'SELECT delFee, id FROM customers WHERE id = ?',
      [paidItems[0].custId]
    );

    let newDate;
    if (isInvoiceedit) {
      const [dbNewDate] = await connection.query(
        'SELECT DATE_FORMAT(newDate, "%Y-%m-%d, %H:%i:%s") AS newDate FROM posinvoices WHERE id = ?',
        [req.body.invoiceNum]
      );
      newDate = dbNewDate[0].newDate;
    } else newDate = req.body.newDate;

    const {
      customerId, deliveryId, workerId, orders, total, discount, netTotal,
      invStatus, totalQuantity, note, priceLevel, computerName, itemIds
    } = req.body.posInvoiceData;
    const delFee = customer[0].delFee;

    const [addedInvoice] = await connection.query(
      `INSERT INTO posinvoices (
        newDate, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal,
        invStatus, totalQuantity, note, priceLevel, computerName, itemIds
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newDate, customerId, delFee, deliveryId, workerId,
        orders, total, discount, netTotal, invStatus, totalQuantity,
        note, priceLevel, computerName, itemIds]
    );
    const addInvId = addedInvoice.insertId;
    await handleLoanAndFetch(req, addInvId, res, invCheckbox, connection);

    const updateCases = paidItems
      .map(i => `WHEN ${i.id} THEN quantity - ${i.sellQnt}`)
      .join(' ');
    const updateSql = `UPDATE items SET quantity = CASE id ${updateCases} END WHERE id IN (${ids.join(',')})`;
    await connection.query(updateSql);

    const placeHolders = paidItems.map(() => '(?, ?, ?, ?)').join(', ');
    const values = paidItems.flatMap(i => [addInvId, i.id, i.sellQnt, i.sellPri]);
    await connection.query(
      `INSERT INTO positems (pos_id, itemId, quantity, sellPrice) VALUES ${placeHolders}`,
      values
    );

    const paItIds = paidItems.map(i => i.id);
    const [stItems] = await connection.query(`
      SELECT
        entInv.invStatus,
        stIt.id,
        stIt.inv_id,
        stIt.itemId,
        stIt.quantity,
        stIt.lastQuantity,
        stIt.buyPrice
      FROM stockitems AS stIt
      LEFT JOIN stockentinvs AS entInv ON stIt.inv_id = entInv.id
      WHERE
        stIt.lastQuantity != 0 AND
        entInv.invStatus != 'Pending' AND
        stIt.itemId IN (${paItIds})
      FOR UPDATE
    `);

    let itemPosDet = [];
    for (const item of paidItems) {
      let remainingQuantity = item.sellQnt;
      const tarStItems = stItems.filter(i => i.itemId === item.id);
      const temp = { itemId: item.id, posQnt: item.sellQnt, sellPri: item.sellPri, itemStInvs: [] };

      for (const st of tarStItems) {
        if (remainingQuantity === 0) break;

        if (st.lastQuantity >= remainingQuantity) {
          st.lastQuantity -= remainingQuantity;
          temp.itemStInvs.push({ itemId: item.id, stInvs: st.inv_id, stQnt: remainingQuantity });
          await connection.query('UPDATE stockitems SET lastQuantity = ? WHERE id = ?', [st.lastQuantity, st.id]);
          remainingQuantity = 0;
        } else {
          remainingQuantity -= st.lastQuantity;
          temp.itemStInvs.push({ itemId: item.id, stInvs: st.inv_id, stQnt: st.lastQuantity });
          await connection.query('UPDATE stockitems SET lastQuantity = 0 WHERE id = ?', [st.id]);
        }
      }

      itemPosDet.push(temp);
    }

    const itemStockInvoices = itemPosDet.some(i => i.itemStInvs.length);
    if (itemStockInvoices) {
      const placeholders = [];
      const values = [];
      itemPosDet.forEach(i => {
        i.itemStInvs.forEach(it => {
          placeholders.push('(?, ?, ?, ?)');
          values.push(addInvId, i.itemId, it.stQnt, it.stInvs);
        });
      });
      await connection.query(
        `INSERT INTO targstockinvs (pos_id, itemId, quantity, stockInv_id) VALUES ${placeholders.join(', ')}`,
        values
      );
    }

    await connection.commit();

    const { wor } = req.query;
    const extra = req.body.loanCheckbox ? 'Loan' : '';
    if (!isInvoiceedit) await addReport('Invoice Paid', note, extra, wor, addInvId, customer[0].id, netTotal, deliveryId)
    else await addReport('Invoice Submitted', note, extra, wor, addInvId, customer[0].id, netTotal, deliveryId);

    if (!invCheckbox) res.json({ success: true });
  } catch (err) {
    await connection.rollback();
    console.error(err);
  } finally {
    connection.release();
  }
});

async function payItemsForJard(req, conn, id, sellQnt, sellPri) {
  const { computerName, newDate, workerId } = req.body;
  const totalAm = sellQnt * sellPri;
  const posData = {
    customerId: '5299',
    deliveryId: '1',
    workerId,
    total: totalAm,
    orders: 1,
    discount: 0,
    netTotal: totalAm,
    invStatus: 'Paid',
    totalQuantity: sellQnt, // The same as sellQnt because one item quantity
    note: '',
    priceLevel: 'Price Four',
    computerName,
    itemIds: [JSON.stringify(id)]
  }

  const paidItems = [{
    id, sellQnt, name: '', custId: 5299, sellPri
  }];
  const ids = paidItems.map(i => i.id);

  const [rows] = await conn.query(
    `SELECT id, quantity FROM items WHERE id IN (${ids.join(',')}) FOR UPDATE`
  );

  let insufficientItem = null;
  for (const item of paidItems) {
    const dbItem = rows.find(r => r.id === item.id);
    if (!dbItem || dbItem.quantity < item.sellQnt) {
      insufficientItem = item.name;
      break;
    }
  }
  if (insufficientItem) {
    await conn.rollback();
    return res.json({ success: false, itemName: insufficientItem });
  }

  const {
    customerId, deliveryId, orders, total, discount, netTotal,
    invStatus, totalQuantity, note, priceLevel, itemIds
  } = posData;
  const delFee = 0;

  const [addInv] = await conn.query(
    `INSERT INTO posinvoices (
      newDate, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal,
      invStatus, totalQuantity, note, priceLevel, computerName, itemIds
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newDate, customerId, delFee, deliveryId, workerId,
      orders, total, discount, netTotal, invStatus, totalQuantity,
      note, priceLevel, computerName, JSON.stringify(itemIds)]
  );

  const addInvId = addInv.insertId;

  const updateCases = paidItems
    .map(i => `WHEN ${i.id} THEN quantity - ${i.sellQnt}`)
    .join(' ');
  const updateSql = `UPDATE items SET quantity = CASE id ${updateCases} END WHERE id IN (${ids.join(',')})`;
  await conn.query(updateSql);

  const placeHolders = paidItems.map(() => '(?, ?, ?, ?)').join(', ');
  const values = paidItems.flatMap(i => [addInvId, i.id, i.sellQnt, i.sellPri]);
  await conn.query(
    `INSERT INTO positems (pos_id, itemId, quantity, sellPrice) VALUES ${placeHolders}`,
    values
  );

  const paItIds = paidItems.map(i => i.id);
  const [stItems] = await conn.query(`
    SELECT
      entInv.invStatus,
      stIt.id,
      stIt.inv_id,
      stIt.itemId,
      stIt.quantity,
      stIt.lastQuantity,
      stIt.buyPrice
    FROM stockitems AS stIt
    LEFT JOIN stockentinvs AS entInv ON stIt.inv_id = entInv.id
    WHERE
      stIt.lastQuantity != 0 AND
      entInv.invStatus != 'Pending' AND
      stIt.itemId IN (${paItIds})
    FOR UPDATE
  `);

  let itemPosDet = [];
  for (const item of paidItems) {
    let remainingQuantity = item.sellQnt;
    const tarStItems = stItems.filter(i => i.itemId === item.id);
    const temp = { itemId: item.id, posQnt: item.sellQnt, sellPri: item.sellPri, itemStInvs: [] };

    for (const st of tarStItems) {
      if (remainingQuantity === 0) break;

      if (st.lastQuantity >= remainingQuantity) {
        st.lastQuantity -= remainingQuantity;
        temp.itemStInvs.push({ itemId: item.id, stInvs: st.inv_id, stQnt: remainingQuantity });
        await conn.query('UPDATE stockitems SET lastQuantity = ? WHERE id = ?', [st.lastQuantity, st.id]);
        remainingQuantity = 0;
      } else {
        remainingQuantity -= st.lastQuantity;
        temp.itemStInvs.push({ itemId: item.id, stInvs: st.inv_id, stQnt: st.lastQuantity });
        await conn.query('UPDATE stockitems SET lastQuantity = 0 WHERE id = ?', [st.id]);
      }
    }

    itemPosDet.push(temp);
  }

  const itemStockInvoices = itemPosDet.some(i => i.itemStInvs.length);
  if (itemStockInvoices) {
    const placeholders = [];
    const values = [];
    itemPosDet.forEach(i => {
      i.itemStInvs.forEach(it => {
        placeholders.push('(?, ?, ?, ?)');
        values.push(addInvId, i.itemId, it.stQnt, it.stInvs);
      });
    });
    await conn.query(
      `INSERT INTO targstockinvs (pos_id, itemId, quantity, stockInv_id) VALUES ${placeholders.join(', ')}`,
      values
    );
  }

  const { wor } = req.query;
  await addReport('Invoice Paid', '', '', wor, addInvId, 5299, netTotal, 1);
}

async function addStockItmsForJard(id, quantity, conn, req) {
  const [itemrows] = await conn.query('SELECT buyPrice FROM items WHERE id = ? FOR UPDATE', [id]);
  const item = itemrows[0];

  const { workerId } = req.body;

  const insSql = `INSERT INTO stockentinvs (invStatus, sku, remark, kilos, kiloPrice, todayDoller, todayRMB, workerId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  const [result] = await conn.query(insSql, ['Submitted', 'Jard', '', 0, 0, 0, 0, workerId]);

  const inv_id = result.insertId;
  const items = [{ id, buyPrice: item.buyPrice, quantity, lastQuantity: quantity }];
  const values = [];
  const placeHols = items.map(i => `(?, ?, ?, ?, ?)`).join(', ');
  for (const i of items) values.push(inv_id, i.id, i.quantity, i.quantity, i.buyPrice);

  const quantityCases = items.map(i => `WHEN ${i.id} THEN quantity + ${i.quantity}`).join(' ');
  const updateItemQntSql = `
    UPDATE items set quantity = CASE id
    ${quantityCases} END WHERE id IN (${[id]})
  `;
  await conn.query(updateItemQntSql);

  const sql = `INSERT INTO stockitems (inv_id, itemId, quantity, lastQuantity, buyPrice) VALUES ${placeHols}`;
  await conn.query(sql, values);

  const { wor } = req.query;
  const [tarStIts] = await conn.query('SELECT quantity, buyPrice FROM stockitems  WHERE inv_id = ?', [inv_id]);
  let amount = 0;
  tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));

  await addReport('Stock Submitted', `${amount}, ${'sth'}, ${'sth2, time'},${'Jard'}`, '', wor, inv_id, null, amount, null);
}

async function fetchCustomerDeliveryLoansAndCancel2Invoice(custId, delId, invoiceNum, addedInvNum, res, invCheckbox, connection) {
  if (!invCheckbox) return;
  const sql = `SELECT id, name FROM customers WHERE id = ?;
    SELECT name FROM deliveries WHERE id = ?;
    SELECT customer_id, amount FROM loans WHERE customer_id = ?;
  `;
  const [resultaka] = await connection.query(sql, [custId, delId, custId, invoiceNum]);
  res.json({
    success: true,
    newInvNum: addedInvNum,
    customer: resultaka[0][0],
    delivery: resultaka[1][0],
    loanList: resultaka[2],
  });
}

async function handleLoanAndFetch(req, addedInvNum, res, invCheckbox, conn) {
  const { isInvoiceedit, loanCheckbox, loanDetail, custId, delId, invoiceNum, amount } = req.body;
  const POS = !isInvoiceedit;
  if (loanCheckbox) {
    if (POS) {
      const sql = 'INSERT INTO loans (amount, invoiceNum, note, customer_id) VALUES (?, ?, ?, ?)';
      const { amount, note, customer_id } = loanDetail;
      await conn.query(sql, [amount, addedInvNum, note, customer_id]);
      await fetchCustomerDeliveryLoansAndCancel2Invoice(custId, delId, invoiceNum, addedInvNum, res, invCheckbox, conn);
    } else if (isInvoiceedit) {
      const sql = `SELECT id FROM loans WHERE invoiceNum = ?;
      SELECT id FROM loans WHERE customer_id = ? AND note = 'All Paid'`;
      const [result] = await conn.query(sql, [invoiceNum, Number(custId)]);
      const currLoan = result[0];
      const PaidLoans = result[1];
      const latestAllpaid = PaidLoans?.reduce((max, loan) => (loan.id > (max?.id || 0) ? loan : max), null);
      if (currLoan.length !== 0 && (latestAllpaid ? latestAllpaid.id < currLoan[0].id : true)) {
        const loanId = currLoan[0].id;
        const sql = `UPDATE loans SET amount = ?, invoiceNum = ?, customer_id = ?, oldAmount = 0 WHERE id = ?`;
        await conn.query(sql, [amount, addedInvNum, Number(custId), loanId]);
        await fetchCustomerDeliveryLoansAndCancel2Invoice(custId, delId, invoiceNum, addedInvNum, res, invCheckbox, conn);
      } else {
        const sql = 'INSERT INTO loans (amount, invoiceNum, note, customer_id) VALUES (?, ?, ?, ?)';
        const { amount, note, customer_id } = loanDetail;
        await conn.query(sql, [amount, addedInvNum, note, customer_id]);
        await fetchCustomerDeliveryLoansAndCancel2Invoice(custId, delId, invoiceNum, addedInvNum, res, invCheckbox, conn);
      }
    }
  } else if (invCheckbox) {
    await fetchCustomerDeliveryLoansAndCancel2Invoice(custId, delId, invoiceNum, addedInvNum, res, invCheckbox, conn);
  }

  if (isInvoiceedit) {
    const sql = `UPDATE posinvoices SET invStatus = 'Canceled2' WHERE id = ?`;
    await conn.query(sql, [invoiceNum]);

    const relInvSql = 'SELECT id, rel_inv_num FROM posinvoices WHERE id = ? FOR UPDATE';
    const [currInv] = await conn.query(relInvSql, [invoiceNum]);
    let newRelInvNum = `${currInv[0].id}-2`;
    if (!currInv[0].rel_inv_num) {
      await conn.query('UPDATE posinvoices SET rel_inv_num = ? WHERE id = ?', [newRelInvNum, addedInvNum]);
    } else {
      const invNumPart = Number(currInv[0].rel_inv_num.split('-')[0]);
      const timesPart = Number(currInv[0].rel_inv_num.split('-')[1]);
      newRelInvNum = `${invNumPart}-${timesPart + 1}`;
      await conn.query('UPDATE posinvoices SET rel_inv_num = ? WHERE id = ?', [newRelInvNum, addedInvNum]);
    }
  }
}

// Canceling (an) items(s)
app.post('/cancel-item', async (req, res) => {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const soldItems = req.body.soldItems;
    const currInvId = req.body.invId;

    const sql99 = 'SELECT invStatus, customerId, deliveryId, netTotal FROM posinvoices WHERE id = ? FOR UPDATE';
    const [posInv] = await conn.query(sql99, [currInvId]);
    if (posInv[0].invStatus !== 'Paid') {
      await conn.rollback();
      return res.json({ invStat: 'NotPaid' });
    }

    const sql1 = 'UPDATE posinvoices SET invStatus = ? WHERE id = ?';
    await conn.query(sql1, ['Canceled', currInvId]);

    const ids = soldItems.map(i => i.id);
    if (ids.length === 0) throw new Error('No item exists');

    const soldIds = soldItems.map(item => item.id);
    await conn.query(`SELECT id FROM items WHERE id IN (${soldIds.join(',')}) FOR UPDATE`);
    // This line is just for locking these rows.

    const qntCases = soldItems.map(i => `WHEN ${i.id} THEN quantity + ${i.qnt}`).join(' ');
    const sql3 = `
      UPDATE items SET quantity = CASE id
      ${qntCases} END WHERE id IN (${soldIds.join(',')})
    `;
    await conn.query(sql3);

    const sql0 = `SELECT itemId, stockInv_id, quantity FROM targstockinvs WHERE pos_id = ? FOR UPDATE`;
    const [targStItems] = await conn.query(sql0, [currInvId]);

    const caseClauses = targStItems
      .map(() => `WHEN itemId = ? AND inv_id = ? THEN lastQuantity + ?`)
      .join(' ');
    const inTuples = targStItems.map(() => `(?, ?)`).join(', ');
    const sql11 = `
      UPDATE stockitems SET lastQuantity = CASE
      ${caseClauses}
      END WHERE (itemId, inv_id) IN (${inTuples});
    `;
    const params = [
      ...targStItems.flatMap(u => [u.itemId, u.stockInv_id, u.quantity]),
      ...targStItems.flatMap(u => [u.itemId, u.stockInv_id])
    ];
    await conn.query(sql11, params);

    const custId = posInv[0].customerId;
    const [currLoan] = await conn.query('SELECT id FROM loans WHERE invoiceNum = ? FOR UPDATE', [currInvId]);
    const [PaidLoans] = await conn.query("SELECT id FROM loans WHERE customer_id = ? AND note = 'All Paid' FOR UPDATE", [custId]);

    const latestAllpaid = PaidLoans?.reduce((max, loan) => (loan.id > (max?.id || 0) ? loan : max), null);
    const loanExists = currLoan.length !== 0 && (latestAllpaid ? latestAllpaid.id < currLoan[0].id : true);
    if (loanExists) {
      await conn.query('UPDATE loans SET amount = 0 WHERE invoiceNum = ?', [currInvId]);
    }

    const extra = loanExists ? 'LoanExists' : '';
    const { wor } = req.query;
    const { deliveryId, netTotal } = posInv[0];

    const isNotEqualDateJardSubmittedBefore = await dbQuery('SELECT rel_inv_num, newDate FROM posinvoices WHERE id = ?', [currInvId]);
    const tarRep = isNotEqualDateJardSubmittedBefore[0];
    if (tarRep.rel_inv_num) {
      const sql = `
        UPDATE reports r
        LEFT JOIN posinvoices p ON p.id = r.subId
        SET r.note = ?
        WHERE
          r.action = ? AND
          p.newDate = ?
      `;
      await dbQuery(sql, ['NotCounted', 'Invoice Canceled', tarRep.newDate]);
    }
    await addReport('Invoice Canceled', '', extra, wor, currInvId, custId, netTotal, deliveryId);

    await conn.commit();
    res.json({ success: true });
  } catch (err) {
    await conn.rollback();
    console.error(err)
  } finally {
    conn.release();
  }
})

// if I click the invioce print without paying items
app.get('/onlyClickInvoicePrint', (req, res) => {
  const custId = req.query.custId;
  const delId = req.query.delId;
  const currInvId = req.query.currInvId;
  db.query('SELECT * FROM customers WHERE id = ?', [custId], (err, customer) => {
    if (err) { console.error(err); res.status(500); }
    db.query('SELECT * FROM deliveries WHERE id = ?', [delId], (err, delivery) => {
      if (err) { console.error(err); res.status(500); }
      db.query('SELECT * FROM loans WHERE customer_id = ?', [custId], (err, loanList) => {
        if (err) { console.error(err); res.status(500); }
        const sql = `SELECT id, DATE_FORMAT(newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    items, total, discount, netTotal, note, invStatus, totalQuantity, customerId,
    deliveryId, workerId, orders, priceLevel, computerName
    FROM posinvoices
    WHERE id = ?`;
        db.query(sql, [currInvId], (err, tarPosInv) => {
          if (err) { console.error(err); res.status(500); }
          res.json({ customer: customer[0], delivery: delivery[0], loanList, currInv: tarPosInv[0] });
        })
      })
    })
  })
})

// Add a new item
app.post('/items', (req, res) => {
  const { id, SKU, boxId, disable, noExcel, brand, model, category, quality, quantity, buyPrice, priceOne, display_order, changingId } = req.body;
  const sql = 'INSERT INTO items (id, SKU, boxId, disable, noExcel, brand, model, category, quality, quantity, buyPrice, priceOne, display_order, changingId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  db.query(sql, [id, SKU, boxId, disable, noExcel, brand, model, category, quality, quantity, buyPrice, priceOne, display_order, changingId], (err, result) => {
    if (err) {
      console.error('Error adding item:', err);
      res.status(500).send(err);
      return;
    }
    res.json({ id: result.insertId, ...req.body });
  });
});

// add an order to the items
app.post("/update-order", (req, res) => {
  const { orderedItems } = req.body; // Array of ordered item IDs
  let query = "UPDATE items SET display_order = CASE id ";
  let values = [];

  orderedItems.forEach((id, index) => {
    query += `WHEN ? THEN ? `;
    values.push(id, index);
  });

  query += "END WHERE id IN (?)";
  values.push(orderedItems);

  db.query(query, values, (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ success: true });
  });
});

// add an order to the items
app.post("/update-orderMine", (req, res) => {
  const targRowId = req.query.targRowId;
  const toLower = req.body.toLower;
  const transfereditemId = req.query.transfereditemId;
  db.query('SELECT * FROM items WHERE id = ?', [targRowId], (err, item) => {
    if (err) { console.error(err); return res.status(500); }
    const targItem = item[0];
    const newOrder = toLower ? (Number(targItem.display_order) + 0.1) : (Number(targItem.display_order) - 0.1);
    db.query('UPDATE items SET display_order = ? WHERE id = ?', [newOrder, transfereditemId], (err) => {
      if (err) { console.error(err); return res.status(500); }
      db.query('SELECT id FROM items ORDER BY display_order', (err, allItemIds) => {
        if (err) { console.error(err); return res.status(500); }
        let orderNum = 0;
        const cases = allItemIds.map(item => {
          const str = `WHEN ${item.id} THEN ${orderNum}`;
          orderNum++;
          return str;
        }).join(' ');
        const ids = allItemIds.map(item => item.id);
        const sql = `UPDATE items SET display_order = CASE id ${cases} END WHERE id IN (${ids.join(',')})`
        db.query(sql, (err) => {
          if (err) { console.error(err); return res.status(500); }
          res.json({ success: true })
        })
      })
    })
  })
});

// Update an item
app.put('/items/:id', (req, res) => {
  const itemId = req.params.id;
  const updatedField = req.body; // The updated field will be dynamically passed (e.g., brand, model, etc.)
  // Since you're updating a specific field, we'll use the name of the field dynamically
  const fieldName = Object.keys(updatedField)[0];  // Get the key of the updated field (e.g., brand, model)
  const fieldValue = updatedField[fieldName];      // Get the value of the updated field

  const sql = `UPDATE items SET ${fieldName} = ? WHERE id = ?`;

  db.query(sql, [fieldValue, itemId], (err, result) => {
    if (err) {
      console.error('Error updating item:', err);
      res.status(500).send('Internal Server Error');
      return;
    }
    res.json({ id: itemId, [fieldName]: fieldValue }); // Return the updated item
  });
});

// Updadte multiple item prices once
app.put('/multipleItems/buyPrice', async (req, res) => {
  const items = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Invalid items array" });
  }
  const ids = items.map(item => item.id);
  const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
  const sql = `
  UPDATE items
  SET buyPrice = CASE id
  ${priceCases}
  END
  WHERE id IN (${ids.join(',')})`

  db.query(sql, (err, rows) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.json(rows); // ✅ rows = array of items
  });
})

// Updadte multiple item quantities once
app.put('/multipleItems/quantity', async (req, res) => {
  const items = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Invalid items array" });
  }
  const ids = items.map(item => item.id);
  const quantityCases = items.map(item => `WHEN ${item.id} THEN ${item.quantity}`).join(' ');
  const sql = `
  UPDATE items
  SET quantity = CASE id
  ${quantityCases}
  END
  WHERE id IN (${ids.join(',')})`

  db.query(sql, (err, rows) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.json(rows); // ✅ rows = array of items
  });
})

// Delete an item
app.delete('/items/:id', (req, res) => {
  const itemId = req.params.id;
  db.query('DELETE FROM items WHERE id = ?', [itemId], (err, result) => {
    if (err) {
      console.error('Error deleting item:', err);
      res.status(500).send(err);
      return;
    }
    res.sendStatus(200);
  });
});

function getFiltItemsQuery(limit, searchTerms, brandDivVal, categoryDivVal, callback) {
  let sql = `SELECT
  i.id,
  b.name AS brand_name,
  m.name AS model_name,
  c.name AS category_name,
  q.name AS quality_name,
  cl.name AS color_name,
  i.quantity,
  i.buyPrice,
  i.priceOne0,
  i.priceTwo,
  i.priceThree,
  i.priceOne,
  i.priceFive,
  i.priceSix,
  i.priceSevin,
  i.display_order,
  i.changingId,
  i.buy_price_id,
  i.universal_id,
  i.SKU,
  i.boxId,
  i.disable,
  i.noExcel,
  i.discription,
  c.circle_ball AS ball
  FROM items i
  JOIN brand b ON i.brand = b.id
  JOIN model m ON i.model = m.id
  JOIN category c ON i.category = c.id
  JOIN quality q ON i.quality = q.id
  JOIN color cl ON i.color = cl.id
  WHERE 1=1`;
  const values = [];
  for (const term of searchTerms) {
    sql += `
    AND (
    LOWER(b.name) LIKE ? OR
    LOWER(m.name) LIKE ? OR
    LOWER(c.name) LIKE ? OR
    LOWER(q.name) LIKE ? OR
    LOWER(cl.name) LIKE ? OR
    LOWER(i.SKU) LIKE ? OR
    LOWER(i.boxId) LIKE ? OR
    LOWER(i.discription) LIKE ?
    )
    `
    const wildcardTerm = `%${term}%`;
    values.push(wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm, wildcardTerm)
  }

  if (brandDivVal) {
    sql += `AND b.name = ?`;
    values.push(brandDivVal)
  }
  if (categoryDivVal) {
    sql += `AND c.name = ?`;
    values.push(categoryDivVal)
  }

  sql += ` ORDER BY i.display_order ASC LIMIT ?;`;
  values.push(limit);

  db.query(sql, values, callback)
}

// Delete an item
app.delete('/items-delAndGet/:id', (req, res) => {
  const itemId = req.params.id;
  let limit = parseInt(req.query.limit, 10) || 70; // default to 1000000 if not provided
  const search = `%${req.query.search || ''}%`;
  const searchTerms = search.toLocaleLowerCase().split(' ');
  const brandDivVal = req.query.brandDivVal === 'Select brand..' ? '' : req.query.brandDivVal;
  const categoryDivVal = !req.query.categoryDivVal ? false : req.query.categoryDivVal === 'Select category..' ? '' : req.query.categoryDivVal.replace(/plus/g, '+');

  db.query('SELECT * FROM stockitems WHERE itemId = ? LIMIT 1', [itemId], (err, tarItems) => {
    if (err) { console.error(err); return res.status(500); }
    const exists = tarItems.length !== 0;
    if (exists) { return res.json({ item: 'exists' }) }
    db.query('DELETE FROM items WHERE id = ?', [itemId], (err, result) => {
      if (err) {
        console.error('Error deleting item:', err); return res.status(500).send(err);
      }
      getFiltItemsQuery(limit, searchTerms, brandDivVal, categoryDivVal, (err, filtItems) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ filtItems });
      });
    })
  });
});

// Stock Entry:---------

// Fetch all stock entry invoices
app.get('/stockentinvs', (req, res) => {
  const sql = 'SELECT id, DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate, invStatus, sku FROM stockentinvs';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching stock entry invoices:', err);
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(result)
  })
});

// Fetch all stock entry invoices
app.get('/stockentinvs-items', (req, res) => {
  let sql = `
  SELECT
    st.inv_id,
    st.quantity,
    st.buyPrice
  FROM stockitems st
    JOIN items i ON i.id = st.itemId
    JOIN brand b ON b.id = i.brand
    JOIN model m ON m.id = i.model
    JOIN category c ON c.id = i.category
    JOIN quality q ON q.id = i.quality
  `;
  db.query(sql, (err, stockItems) => {
    if (err) { console.error(err); return res.status(500) }

    const values = [];
    const { searVal, limit, jard, date } = req.query;
    const isJardCheck = jard === 'true';

    let sql = `
      SELECT
        stInv.id,
        DATE_FORMAT(stInv.nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
        stInv.invStatus,
        stInv.sku,
        stInv.remark,
        w.name AS worker
      FROM stockentinvs stInv
        JOIN workers w ON w.id = stInv.workerId
      WHERE 1=1
    `;
    if (searVal !== '') {
      const spliVal = searVal.split(' ')
      sql += `
      AND EXISTS (
      SELECT 1 FROM stockitems st
      JOIN items i ON i.id = st.itemId
      WHERE stInv.id = st.inv_id
      `
      spliVal.forEach(term => {
        sql += ' AND ('
        sql += `i.fullName LIKE ? OR stInv.remark LIKE ? OR stInv.sku LIKE ? OR nowDate LIKE ? OR stInv.id LIKE ?`;
        const wildcaTer = `%${term}%`;
        values.push(wildcaTer, wildcaTer, wildcaTer, wildcaTer, wildcaTer);
        sql += `)`
      })
      sql += `)`
    }

    if (isJardCheck) {
      sql += ` AND stInv.sku = 'Jard'`;
    } else {
      sql += ` AND stInv.sku != 'Jard'`;
    }

    if (date && date.trim() !== '') {
      const parts = date.split(/\s+to\s+|,|\/|~/).map(s => s.trim()).filter(Boolean);
      if (parts.length === 1) {
        sql += ` AND DATE(nowDate) = '${parts[0]}'`;
      } else if (parts.length >= 2) {
        sql += ` AND DATE(nowDate) BETWEEN '${parts[0]}' AND '${parts[1]}'`;
      }
    }

    sql += ` ORDER BY stInv.id DESC LIMIT ${limit}`
    db.query(sql, values, (err, stockInvs) => {
      if (err) { console.error(err); return res.status(500) } res.json({ stockInvs, stockItems })
    })
  })
});

app.delete('/items-updateAndDeleteStock', async (req, res) => {
  const conn = await db.promise().getConnection();

  try {
    await conn.beginTransaction();

    const stockInvId = req.query.stockInvId;

    const sql = `
      SELECT
        stInvs.id,
        DATE_FORMAT(stInvs.nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
        stInvs.sku,
        stInvs.invStatus,
        stInvs.remark,
        JSON_ARRAYAGG(JSON_OBJECT(
          'id', stockitems.id,
          'inv_id', stockitems.inv_id,
          'itemId', stockitems.itemId,
          'quantity', stockitems.quantity,
          'lastQuantity', stockitems.lastQuantity,
          'buyPrice', stockitems.buyPrice
        )) AS items
      FROM stockentinvs stInvs
      LEFT JOIN
      stockitems ON stockitems.inv_id = stInvs.id
      WHERE stInvs.id = ?
      FOR UPDATE
    `
    const [DbStockInv] = await conn.query(sql, [stockInvId]);
    if (DbStockInv.length === 0) {
      await conn.rollback();
      return res.json({ invoice: 'AlrDeleted' });
    }

    const stockInv = DbStockInv[0];
    const stockInvItems = stockInv.items;
    const used = stockInvItems.some(item => item.quantity > item.lastQuantity);
    if (used) {
      await conn.rollback();
      return res.json({ used: 'used' });
    }


    if (stockInv.invStatus !== 'Pending') {
      const quantityCases = stockInvItems.map(item => `WHEN ${item.itemId} THEN quantity - ${item.quantity}`).join(' ');
      const ids = stockInvItems.map(item => item.itemId);
      const sql = `UPDATE items SET quantity = CASE id ${quantityCases} END WHERE id IN (${ids.join(',')})`;
      await conn.query(sql);
    }


    const [deletedStIts] = await conn.query('SELECT quantity, buyPrice FROM stockitems WHERE inv_id = ?', [stockInvId]);
    // Becareful of the deletedStIts not come after they are deleted.
    await conn.query('DELETE FROM stockitems WHERE inv_id = ?', [stockInvId]);


    const befDelStockInv = (await dbQuery('SELECT DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS stoDate, sku FROM stockentinvs WHERE id = ?', [stockInvId]))[0];
    const [result] = await conn.query('DELETE FROM stockentinvs WHERE id = ?', [stockInvId]);

    const { wor } = req.query;
    let amount = 0;
    deletedStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));
    await addReport(`Stock Deleted`, `${stockInv.invStatus},${befDelStockInv.sku}`, `${befDelStockInv.stoDate}`, wor, stockInvId, null, amount, null)

    await conn.commit();
    res.json({ result });
  } catch (err) {
    await conn.rollback();
    console.error(err)
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }

})

// Fetch a stock entry invoice by ID
app.get('/stockentinvs/:id', (req, res) => {
  const invoiceId = req.params.id;
  const sql = 'SELECT * FROM stockentinvs WHERE id = ?';
  db.query(sql, [invoiceId], (err, result) => {
    if (err) {
      console.error('Error fetching the stock entry invoice')
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(result[0]);
  })
});

// Fetch a stock entry invoice by ID
app.get('/stockentinvs-get/:id', (req, res) => {
  const invoiceId = req.params.id;
  const sql = `
  SELECT
  id,
  DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
  sku,
  remark,
  kilos,
  kiloPrice,
  todayDoller,
  todayRMB,
  pending_amount,
  invStatus
  FROM stockentinvs
  WHERE id = ?
  `;
  db.query(sql, [invoiceId], (err, invoice) => {
    if (err) { console.error(err); return res.status(500); }
    const sql = `
    SELECT
    st.itemId,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS itemName,
    CONCAT(
    IFNULL(i.boxId, ''), ' ',
    IFNULL(i.SKU, ''), ' ',
    IFNULL(i.discription, '')
    ) AS itemDet,
    st.lastQuantity,
    st.quantity,
    st.buyPrice
    FROM stockitems st
    JOIN items i ON i.id = st.itemId
    JOIN brand b ON b.id = i.brand
    JOIN model m ON m.id = i.model
    JOIN category c ON c.id = i.category
    JOIN quality q ON q.id = i.quality
    JOIN color cl ON cl.id = i.color
    WHERE st.inv_id = ?
    `;
    db.query(sql, [invoiceId], (err, stokcItems) => {
      if (err) { console.error(err); return res.status(500) }
      invoice = invoice[0];
      invoice.items = stokcItems;
      res.json({ invoice });
    })
  })
});

// Add a new stock entry invoice
app.post('/stockentinvs-checkBox', async (req, res) => {
  const { items, invStatus, sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount } = req.body.newStockEntryInv;
  const newItemIds = JSON.parse(items).map(it => it.id);

  const ids = await dbQuery(`SELECT id FROM items WHERE id IN (${newItemIds})`);
  const notFoundIds = newItemIds.some(id => !ids.map(i => i.id).includes(id));
  const invalidId = newItemIds.find(id => !ids.map(i => i.id).includes(id));
  if (notFoundIds) return res.json({ result: 'notFoundId', invalidId });

  const InsSql = 'INSERT INTO stockentinvs (invStatus, sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pending_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
  const result = await dbQuery(InsSql, [invStatus, sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount]);

  const inv_id = result.insertId;
  const newStockItems = JSON.parse(items);
  const values = [];
  const placeHols = newStockItems.map(i => `(?, ?, ?, ?, ?)`).join(', ');
  for (const i of newStockItems) values.push(inv_id, i.id, i.quantity, i.quantity, i.buyPrice);
  const insSTSql = `INSERT INTO stockitems (inv_id, itemId, quantity, lastQuantity, buyPrice) VALUES ${placeHols}`;
  await dbQuery(insSTSql, values);

  if (req.body.priceBox) {
    const items = req.body.items;
    const ids = items.map(item => item.id);
    const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
    const updBuyPrSql = `
    UPDATE items
    SET buyPrice = CASE id
    ${priceCases}
    END
    WHERE id IN (${ids.join(',')})`
    await dbQuery(updBuyPrSql);

    const selBuysql = `
      SELECT buy_price_id, buyPrice FROM items
      WHERE id IN (${ids.join(', ')})
      AND (buy_price_id IS NOT NULL
      AND buy_price_id != 0)
    `;
    const its = await dbQuery(selBuysql);

    const priCss = its.map(i => `WHEN ${i.buy_price_id} THEN ${i.buyPrice}`).join(' ');
    const selIds = its.map(i => i.buy_price_id);

    const sql = `
      UPDATE items
      SET buyPrice = CASE buy_price_id
      ${priCss} END
      WHERE buy_price_id IN (${selIds.join(', ')})
    `;
    await dbQuery(sql);
  }

  const { wor } = req.query;
  let extra = '';
  if (req.body.priceBox) extra = 'ChangedBuyPr';
  /*
    let amount = 0;
    const tarStIts = await dbQuery('SELECT quantity, buyPrice FROM stockitems WHERE inv_id = ?', [inv_id]);
    tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));
  */
  await addReport(`New Stock Saved`, `${pendAmount}`, extra, wor, result.insertId, null, pendAmount, null)

  res.json(result);
});

// Update the stock entry with multiple fields
app.put('/stockentinvs/:id', async (req, res) => {
  const invoiceId = req.params.id;
  const updatedFields = req.body;

  const fieldNames = Object.keys(updatedFields);
  const fieldValues = Object.values(updatedFields);

  const setClause = fieldNames.map(field => `${field} = ?`).join(', ');
  const sql = `UPDATE stockentinvs SET ${setClause} WHERE id = ?`;

  const result = await dbQuery(sql, [...fieldValues, invoiceId]);

  const { wor } = req.query;
  let amount = 0;
  const tarStIts = await dbQuery('SELECT quantity, buyPrice FROM stockitems WHERE inv_id = ?', [invoiceId]);
  tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));

  const currStInvs = (await dbQuery('SELECT sku FROM stockentinvs WHERE id = ?', [invoiceId]))[0];
  const isJard = currStInvs.sku === 'Jard' ? 'Jard' : '';
  await addReport('Stock Canceled', isJard, '', wor, invoiceId, null, amount, null);

  res.json(result);
});

// Update the stock entry with multiple fields
app.put('/stockentinvs-submit/:id', async (req, res) => {
  const items = req.body.formItems;
  const ids = items.map(item => item.id);

  if (req.body.priceCheckBox) {
    const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
    const updSql = `
      UPDATE items
      SET buyPrice = CASE id
      ${priceCases}
      END
      WHERE id IN (${ids.join(',')})
    `;
    await dbQuery(updSql);

    const selSql = `
      SELECT buy_price_id, buyPrice FROM items
      WHERE id IN (${ids.join(', ')})
      AND (buy_price_id IS NOT NULL
      AND buy_price_id != 0)
    `;
    const its = await dbQuery(selSql);

    const priCss = its.map(i => `WHEN ${i.buy_price_id} THEN ${i.buyPrice}`).join(' ');
    const itIds = its.map(i => i.buy_price_id);

    const sql = `
      UPDATE items
      SET buyPrice = CASE buy_price_id
      ${priCss} END
      WHERE buy_price_id IN (${itIds.join(', ')})
    `;
    await dbQuery(sql);
  }

  const invoiceId = req.params.id;
  const newStockItems = items;
  const itemCases = newStockItems.map(i => `WHEN ${i.id} THEN ${i.buyPrice}`).join(' ');
  let sql = `
    UPDATE stockitems SET buyPrice = CASE itemId
    ${itemCases} END WHERE inv_id = ? AND itemId IN (${ids.join(', ')});
  `;
  const { sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount } = req.body.updatedFeilds;
  sql += `
    UPDATE stockentinvs SET
      invStatus = 'Submitted',
      sku = ?,
      remark = ?,
      kilos = ?,
      kiloPrice = ?,
      todayDoller = ?,
      todayRMB = ? ,
      pending_amount = ?
    WHERE id = ?
    `;
  const result = await dbQuery(sql, [invoiceId, sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount, invoiceId]);

  const { wor } = req.query;
  let extra = '';
  if (req.body.priceCheckBox) extra = 'ChangedBuyPr';
  let amount = 0;
  const tarStIts = await dbQuery('SELECT quantity, buyPrice FROM stockitems WHERE inv_id = ?', [invoiceId]);
  tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));

  const jardSql = `
      SELECT
        r.amount
      FROM reports r
      LEFT JOIN stockentinvs s ON s.id = r.subId
      WHERE r.subId = ? AND r.action = 'Stock Canceled'
      ORDER by r.id DESC
    `; // Shouild be order DESC
  const forJardSt = (await dbQuery(jardSql, [invoiceId]))[0];

  const befDelStockInv = (await dbQuery('SELECT DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS stoDate, sku FROM stockentinvs WHERE id = ?', [invoiceId]))[0];

  await addReport(
    'Stock Submitted Again',
    `${Number(amount)},${Number(forJardSt?.amount) || ''},${befDelStockInv.stoDate},${befDelStockInv.sku}`,
    extra, wor, invoiceId, null, amount, null
  );

  res.json(result);
});

// Update the stock entry with multiple fields
app.put('/stockentinvs-checkBoxEdit/:id', (req, res) => {
  const invoiceId = req.params.id;
  db.query('SELECT * FROM stockentinvs WHERE id = ?', [invoiceId], (err, currentInv) => {
    if (err) { console.error(err); return res.status(500); }
    if (currentInv[0].invStatus !== 'Pending') return res.json({ currentInv: currentInv[0] });
    const updatedFields = req.body.updatedFeilds;
    const fieldNames = Object.keys(updatedFields);
    const fieldValues = Object.values(updatedFields);
    const setClause = fieldNames.map(field => `${field} = ?`).join(', ');
    const sql = `UPDATE stockentinvs SET ${setClause} WHERE id = ?`;
    db.query(sql, [...fieldValues, invoiceId], (err, result) => {
      if (err) { console.error(err); return res.status(500); }
      if (req.body.priceCheckBox) {
        const items = req.body.formItems;
        const ids = items.map(item => item.id);
        const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
        const sql = `
    UPDATE items
    SET buyPrice = CASE id
    ${priceCases}
    END
    WHERE id IN (${ids.join(',')})`

        db.query(sql, (err) => {
          if (err) { console.error(err); return res.status(500); }
          res.json({ currentInv: currentInv[0] });
        });
      } else { res.json({ currentInv: currentInv[0] }); }
    });

  })
});

// Update the stock entry with multiple fields
app.put('/stockentinvs-checkBoxEditNew/:id', async (req, res) => {
  const invoiceId = req.params.id;
  const currInv = await dbQuery('SELECT * FROM stockentinvs WHERE id = ?', [invoiceId]);

  if (currInv[0].invStatus !== 'Pending') return res.json({ currentInv: currInv[0] });
  const newItemIds = JSON.parse(req.body.updatedFeilds.items).map(it => it.id);

  const ids = await dbQuery(`SELECT id FROM items WHERE id IN (${newItemIds})`);
  const notFoundIds = newItemIds.some(id => !ids.map(i => i.id).includes(id));
  const invalidId = newItemIds.find(id => !ids.map(i => i.id).includes(id));
  if (notFoundIds) return res.json({ result: 'notFoundId', invalidId });

  const delSql = `DELETE FROM stockitems WHERE inv_id = ?`;
  await dbQuery(delSql, [invoiceId]);

  const newStockItems = JSON.parse(req.body.updatedFeilds.items);
  const values = [];
  const placeHols = newStockItems.map(i => `(?, ?, ?, ?, ?)`).join(', ');
  for (const i of newStockItems) values.push(invoiceId, i.id, i.quantity, i.quantity, i.buyPrice);

  const insSql = `INSERT INTO stockitems (inv_id, itemId, quantity, lastQuantity, buyPrice) VALUES ${placeHols};`;
  await dbQuery(insSql, values);

  const { sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount } = req.body.updatedFeilds;
  const sql2 = 'UPDATE stockentinvs SET sku = ?, remark = ?, kilos = ?, kiloPrice = ?, todayDoller = ?, todayRMB = ?, pending_amount = ? WHERE id = ?';
  await dbQuery(sql2, [sku, remark, kilos, kiloPrice, todayDoller, todayRMB, pendAmount, invoiceId]);


  if (req.body.priceCheckBox) {
    const items = req.body.formItems;
    const ids = items.map(item => item.id);
    const priceCases = items.map(item => `WHEN ${item.id} THEN ${item.buyPrice}`).join(' ');
    const updSql = `
      UPDATE items
      SET buyPrice = CASE id
      ${priceCases}
      END
      WHERE id IN (${ids.join(',')})
    `;
    await dbQuery(updSql);

    const selSql = `
      SELECT buy_price_id, buyPrice FROM items
      WHERE id IN (${ids.join(', ')})
      AND (buy_price_id IS NOT NULL
      AND buy_price_id != 0)
    `;
    const its = await dbQuery(selSql);
    const priCss = its.map(i => `WHEN ${i.buy_price_id} THEN ${i.buyPrice}`).join(' ');
    const itIds = its.map(i => i.buy_price_id);

    const updBuySql = `
      UPDATE items
      SET buyPrice = CASE buy_price_id
      ${priCss} END
      WHERE buy_price_id IN (${itIds.join(', ')})
    `;
    await dbQuery(updBuySql);
  }

  const { wor } = req.query;
  let extra = '';
  if (req.body.priceCheckBox) extra = 'ChangedBuyPr';
  /*
    let amount = 0;
    const tarStIts = await dbQuery('SELECT quantity, buyPrice FROM stockitems WHERE inv_id = ?', [invoiceId]);
    tarStIts.forEach(i => amount += i.quantity * Number(i.buyPrice));
  */
  const setAmZeroSql = 'UPDATE reports SET amount = ? WHERE subId = ? AND (action = ? OR action = ?)';
  await dbQuery(setAmZeroSql, [0, invoiceId, 'New Stock Saved', 'Saved Stock Updated']);

  await addReport('Saved Stock Updated', `${pendAmount}`, extra, wor, invoiceId, null, pendAmount, null);

  res.json({ currentInv: currInv[0] });
});

// Delete a stock entry invoice
app.delete('/stockentinvs/:id', (req, res) => {
  const invoiceId = req.params.id;
  db.query(`DELETE FROM stockentinvs WHERE id = ${invoiceId}`, (err, result) => {
    if (err) {
      console.error('Error deleting a stock entry invoice');
      return res.status(500).send(err)
    }
    res.status(200).json({ message: 'Invoice deleted successfully' }); // Send JSON response
  })
});

// POS:-----------

// Add a pos invoice
app.post('/posinvoices', (req, res) => {
  const { newDate, items, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal, invStatus, totalQuantity, note, priceLevel, computerName, itemIds } = req.body;
  const sql = `
  INSERT INTO posinvoices (
    newDate, items, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal,
    invStatus, totalQuantity, note, priceLevel, computerName, itemIds
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  db.query(sql, [newDate, items, customerId, delFee, deliveryId, workerId, orders, total, discount, netTotal, invStatus, totalQuantity, note, priceLevel, computerName, itemIds], (err, result) => {
    if (err) {
      console.error('Error adding the pos invoice:', err);
      return res.status(500).send(err);
    }
    res.json(result);
  })
});

// Invoices:--------

// Fetch all pos invoices:
app.get('/posinvoices', (req, res) => {
  const sql = 'SELECT posinvoices.id, DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate, posinvoices.items, customers.name AS customer_name, deliveries.name AS delivery_name, posinvoices.delFee, posinvoices.total, posinvoices.discount, posinvoices.netTotal, posinvoices.note, posinvoices.invStatus, posinvoices.totalQuantity, posinvoices.customerId, posinvoices.deliveryId, posinvoices.workerId, posinvoices.orders, posinvoices.priceLevel, posinvoices.computerName FROM posinvoices JOIN customers ON customers.id = posinvoices.customerId JOIN deliveries ON deliveries.id = posinvoices.deliveryId JOIN workers ON workers.id = posinvoices.workerId';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching pos invoices');
      return res.status(500).send(err);
    }
    res.json(result);
  })
});

// Fetch all posinvoices with filters
app.get('/posinvoicesFilter', (req, res) => {
  const startDate = req.query.startDate;
  const endDate = req.query.endDate;
  const priceSelectVal = req.query.priceSelectVal === 'All' ? '%%' : `%${req.query.priceSelectVal}%`;
  const deliverySelectVal =
    req.query.deliverySelectVal === 'Both' ? '%%'
      : req.query.deliverySelectVal === 'Delivery' ? 'No Delivery'
        : `%${req.query.deliverySelectVal}%`;
  const checkIcon = req.query.checkIcon.includes('fa-circle-check') ? '%Paid%' : '%Canceled%';
  const search = req.query.search.split(',');
  const searchVal = `%${req.query.searchVal || ''}%`;
  const customerName = req.query.customer === '' ? '%%' : `%${req.query.customer}%`;
  const deliveryName = req.query.delivery === '' ? '%%' : `%${req.query.delivery}%`;
  const workerName = req.query.worker === '' ? '%%' : `%${req.query.worker}%`;
  const limit = Number(req.query.limit) || 50;
  let sql = `
    SELECT posinvoices.id,
    DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    posinvoices.items,
    customers.name AS customer_name,
    deliveries.name AS delivery_name,
    workers.name AS worker_name,
    posinvoices.total,
    posinvoices.discount,
    posinvoices.netTotal,
    posinvoices.note,
    posinvoices.invStatus,
    posinvoices.totalQuantity,
    posinvoices.customerId,
    posinvoices.delFee,
    posinvoices.deliveryId,
    posinvoices.workerId,
    posinvoices.orders,
    posinvoices.priceLevel,
    posinvoices.computerName,
    posinvoices.itemIds
    FROM posinvoices
    JOIN customers ON customers.id = posinvoices.customerId
    LEFT JOIN deliveries ON deliveries.id = posinvoices.deliveryId
    LEFT JOIN workers ON workers.id = posinvoices.workerId
    WHERE DATE(posinvoices.newDate) BETWEEN ? AND ?
    AND posinvoices.priceLevel LIKE ?
    AND posinvoices.invStatus LIKE ?
  `;
  const params = [startDate, endDate, priceSelectVal, checkIcon];
  // 🔄 Add itemIds filter with forEach
  if (search[0] !== '') {
    sql += ' AND (';
    search.forEach((id, index) => {
      if (index > 0) sql += ' OR ';
      sql += 'JSON_CONTAINS(itemIds, ?)';
      params.push(`"${id}"`);
    });
    sql += ' OR posinvoices.note LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.id LIKE ?';
    params.push(searchVal);

    sql += ' OR customers.name LIKE ?';
    params.push(searchVal);

    sql += ' OR deliveries.name LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.computerName LIKE ?';
    params.push(searchVal);

    sql += ' OR workers.name LIKE ?';
    params.push(searchVal);

    sql += ')';
  }
  // ✅ Add customer name filter
  sql += ` AND customers.name LIKE ?`;
  params.push(customerName);

  sql += ` AND deliveries.name LIKE ?`;
  params.push(deliveryName);

  sql += ` AND workers.name LIKE ?`;
  params.push(workerName);

  if (deliverySelectVal !== 'No Delivery') {
    sql += ` AND deliveries.name LIKE ?`;
    params.push(deliverySelectVal);
  } else {
    sql += ` AND deliveries.name != ?`;
    params.push(deliverySelectVal);
  }

  sql += ` ORDER BY posinvoices.newDate DESC, posinvoices.id DESC LIMIT ?`;

  params.push(limit);
  db.query(sql, params, (err, result) => {
    if (err) {
      console.error('Error fetching pos invoices');
      return res.status(500).send(err);
    }
    res.json(result);
  });
});

// Fetch all posinvoices with filters
app.get('/posinvoicesFilter-extra', (req, res) => {
  const startDate = req.query.startDate;
  const endDate = req.query.endDate;
  const priceSelectVal = req.query.priceSelectVal === 'All' ? '%%' : `%${req.query.priceSelectVal}%`;
  const deliverySelectVal =
    req.query.deliverySelectVal === 'Both' ? '%%'
      : req.query.deliverySelectVal === 'Delivery' ? 'No Delivery'
        : `%${req.query.deliverySelectVal}%`;
  const checkIcon = req.query.checkIcon.includes('fa-circle-check') ? '%Paid%' : '%Canceled%';
  const searchVal = `%${req.query.searchVal || ''}%`;
  const customerName = req.query.customer === '' ? '%%' : `%${req.query.customer}%`;
  const deliveryName = req.query.delivery === '' ? '%%' : `%${req.query.delivery}%`;
  const workerName = req.query.worker === '' ? '%%' : `%${req.query.worker}%`;
  const limit = Number(req.query.limit) || 50;
  let sql = `
    SELECT posinvoices.id,
    DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    posinvoices.items,
    customers.name AS customer_name,
    deliveries.name AS delivery_name,
    workers.name AS worker_name,
    posinvoices.total,
    posinvoices.discount,
    posinvoices.netTotal,
    posinvoices.note,
    posinvoices.invStatus,
    posinvoices.totalQuantity,
    posinvoices.customerId,
    posinvoices.delFee,
    posinvoices.deliveryId,
    posinvoices.workerId,
    posinvoices.orders,
    posinvoices.priceLevel,
    posinvoices.computerName,
    'itemName', CONCAT(MAX(brand.name), ' ', MAX(model.name), ' ', MAX(category.name), ' ', MAX(quality.name)) AS name,
    posinvoices.itemIds,
    JSON_ARRAYAGG(JSON_OBJECT(
    'inv_id', positems.pos_id,
    'itemId', positems.itemId,
    'quantity', positems.quantity,
    'sellPrice', positems.sellPrice,
    'targstockinvs', (
    SELECT JSON_ARRAYAGG(
    JSON_OBJECT(
    'quantity', targstockinvs.quantity,
    'stockInv_id', targstockinvs.stockInv_id,
    'buyPrice', stockitems.buyPrice
    )
    )
    FROM targstockinvs
    LEFT JOIN stockitems
    ON stockitems.inv_id = targstockinvs.stockInv_id
    AND stockitems.itemId = targstockinvs.itemId
    WHERE targstockinvs.pos_id = positems.pos_id
    AND targstockinvs.itemId = positems.itemId
    ),
    'sku', items.SKU,
    'boxId', items.boxId,
    'existQnt', items.quantity,
    'discrip', items.discription,
    'name', CONCAT(brand.name, ' ', model.name, ' ', category.name, ' ', quality.name)
    )) AS posItems
    FROM posinvoices
    JOIN customers ON customers.id = posinvoices.customerId
    LEFT JOIN deliveries ON deliveries.id = posinvoices.deliveryId
    LEFT JOIN workers ON workers.id = posinvoices.workerId
    LEFT JOIN positems ON positems.pos_id = posinvoices.id
    LEFT JOIN items ON items.id = positems.itemId
    LEFT JOIN brand ON brand.id = items.brand
    LEFT JOIN model ON model.id = items.model
    LEFT JOIN category ON category.id = items.category
    LEFT JOIN quality ON quality.id = items.quality
    WHERE DATE(posinvoices.newDate) BETWEEN ? AND ?
    AND posinvoices.priceLevel LIKE ?
    AND posinvoices.invStatus LIKE ?
  `;
  const params = [startDate, endDate, priceSelectVal, checkIcon];
  // 🔄 Add itemIds filter with forEach
  if (searchVal !== '%%') {
    sql += ' AND (';
    const splittedVal = searchVal.split(' ');
    splittedVal.forEach((part, index) => {
      if (index > 0) sql += ' AND '
      sql += `CONCAT(brand.name, ' ', model.name, ' ', category.name, ' ', quality.name) LIKE ?`;
      params.push(part)
    })

    sql += ' OR posinvoices.note LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.id LIKE ?';
    params.push(searchVal);

    sql += ' OR customers.name LIKE ?';
    params.push(searchVal);

    sql += ' OR deliveries.name LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.computerName LIKE ?';
    params.push(searchVal);

    sql += ' OR workers.name LIKE ?';
    params.push(searchVal);

    sql += ')';
  }
  // ✅ Add customer name filter
  sql += ` AND customers.name LIKE ?`;
  params.push(customerName);

  sql += ` AND deliveries.name LIKE ?`;
  params.push(deliveryName);

  sql += ` AND workers.name LIKE ?`;
  params.push(workerName);

  if (deliverySelectVal !== 'No Delivery') {
    sql += ` AND deliveries.name LIKE ?`;
    params.push(deliverySelectVal);
  } else {
    sql += ` AND deliveries.name != ?`;
    params.push(deliverySelectVal);
  }

  sql += ` GROUP BY posinvoices.id ORDER BY posinvoices.newDate DESC, posinvoices.id DESC LIMIT ?`;
  params.push(limit);
  db.query(sql, params, (err, filtInvs) => {
    if (err) { console.error(err); return res.status(500).send(err); }
    if (req.query.isItemsAllFetched === 'true') return res.json({ filtInvs });
    db.query('SELECT customer_id, invoiceNum FROM loans', (err, loans) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ filtInvs, loans });
    })
  });
});

// Fetch all posinvoices with filters
app.get('/posinvoicesFilter-extra-mine', async (req, res) => {
  const startDate = req.query.startDate;
  const endDate = req.query.endDate;
  const priceSelectVal = req.query.priceSelectVal === 'All' ? '%%' : `%${req.query.priceSelectVal}%`;
  const deliverySelectVal =
    req.query.deliverySelectVal === 'Both' ? '%%'
      : req.query.deliverySelectVal === 'Delivery' ? 'No Delivery'
        : `%${req.query.deliverySelectVal}%`;
  const checkIcon = req.query.checkIcon.includes('fa-circle-check') ? '%Paid%' : '%Canceled%';
  const realSeVal = `${req.query.searchVal || ''}`;
  const searchVal = `%${req.query.searchVal || ''}%`;
  const customerName = req.query.customer === '' ? '%%' : `%${req.query.customer}%`;
  const deliveryName = req.query.delivery === '' ? '%%' : `%${req.query.delivery}%`;
  const workerName = req.query.worker === '' ? '%%' : `%${req.query.worker}%`;
  const limit = Number(req.query.limit) || 50;

  let sql = `
    SELECT
    posinvoices.id,
    posinvoices.rel_inv_num,
    DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
    customers.name AS customer_name,
    deliveries.name AS delivery_name,
    workers.name AS worker_name,
    posinvoices.total,
    posinvoices.discount,
    posinvoices.netTotal,
    posinvoices.note,
    posinvoices.invStatus,
    posinvoices.totalQuantity,
    posinvoices.customerId,
    posinvoices.delFee,
    posinvoices.deliveryId,
    posinvoices.workerId,
    posinvoices.orders,
    posinvoices.priceLevel,
    posinvoices.computerName
    FROM posinvoices
      JOIN customers ON customers.id = posinvoices.customerId
      LEFT JOIN deliveries ON deliveries.id = posinvoices.deliveryId
      LEFT JOIN workers ON workers.id = posinvoices.workerId
      LEFT JOIN positems ON positems.pos_id = posinvoices.id
      LEFT JOIN items ON items.id = positems.itemId
    WHERE DATE(posinvoices.newDate) BETWEEN ? AND ?
    AND posinvoices.priceLevel LIKE ?
    AND posinvoices.invStatus LIKE ?
  `;
  const params = [startDate, endDate, priceSelectVal, checkIcon];
  if (searchVal !== '%%') {
    sql += ' AND (';

    const splitVal = realSeVal.split(' ');
    splitVal.forEach((val, index) => {
      if (index > 0) sql += ' AND ';
      sql += ' items.fullName LIKE ?';
      params.push(`%${val}%`);
    })

    sql += ' OR posinvoices.note LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.id LIKE ?';
    params.push(searchVal);

    sql += ' OR customers.name LIKE ?';
    params.push(searchVal);

    sql += ' OR deliveries.name LIKE ?';
    params.push(searchVal);

    sql += ' OR posinvoices.computerName LIKE ?';
    params.push(searchVal);

    sql += ' OR workers.name LIKE ?';
    params.push(searchVal);

    sql += ')';
  }

  if (customerName !== '%%') {
    sql += ` AND customers.name LIKE ?`;
    params.push(customerName);
  } else if (customerName === '%%' || customerName !== '%Jard%') {
    sql += ` AND customers.name != 'Jard'`;
  }

  if (deliveryName !== '%%') {
    sql += ` AND deliveries.name LIKE ?`;
    params.push(deliveryName);
  }

  if (workerName !== '%%') {
    sql += ` AND workers.name LIKE ?`;
    params.push(workerName);
  }

  if (deliverySelectVal !== 'No Delivery') {
    sql += ` AND deliveries.name LIKE ?`;
    params.push(deliverySelectVal);
  } else {
    sql += ` AND deliveries.name != ?`;
    params.push(deliverySelectVal);
  }

  sql += ` GROUP BY posinvoices.id ORDER BY posinvoices.newDate DESC, posinvoices.id DESC LIMIT ?`;
  params.push(limit);
  let filtInvs = await dbQuery(sql, params);

  let invIds = filtInvs?.map(inv => inv.id);
  if (invIds.length === 0) invIds = -1;

  const posItems = await dbQuery(`SELECT pos_id, itemId FROM positems WHERE pos_id IN (${invIds});`);
  const dbTargStockInvs = await dbQuery(`SELECT pos_id, itemId, quantity, stockInv_id FROM targstockinvs WHERE pos_id IN (${invIds});`);

  filtInvs = filtInvs.map(inv => {
    inv.posItems = posItems.filter(i => { i["targStockInvs"] = []; return i.pos_id === inv.id });
    return inv;
  })
  let targStItemIds = dbTargStockInvs.map(i => i.itemId);
  let targStstockInv_ids = dbTargStockInvs.map(i => i.stockInv_id);
  if (targStItemIds.length === 0) targStItemIds = -1;
  if (targStstockInv_ids.length === 0) targStstockInv_ids = -1;

  const sql3 = `SELECT buyPrice, inv_id, itemId FROM stockitems WHERE itemId IN (${targStItemIds}) AND inv_id in (${targStstockInv_ids})`;
  const stockItems = await dbQuery(sql3);

  filtInvs = filtInvs.map(inv => {
    inv.posItems.forEach(i => {
      const tarStIts = dbTargStockInvs.filter(tarInv => tarInv.pos_id === i.pos_id && tarInv.itemId === i.itemId);
      tarStIts.forEach(item => {
        const stItemBuyPrice = stockItems.find(stIt => item.stockInv_id === stIt.inv_id && item.itemId === stIt.itemId);
        i.targStockInvs.push({
          quantity: item.quantity,
          stockInv_id: item.stockInv_id,
          buyPrice: stItemBuyPrice.buyPrice
        })
      })
    })
    return inv;
  })

  let custIds = filtInvs.map(inv => inv.customerId);
  if (custIds.length === 0) custIds = -1;
  const loans = await dbQuery(`SELECT customer_id, invoiceNum FROM loans WHERE customer_id IN (${custIds})`);
  res.json({ filtInvs, loans });
});

// Getting selected invoices
app.get('/selected-posinvoices', (req, res) => {
  const ids = JSON.parse(req.query.ids);
  const custId = req.query.custId;
  if (ids.length === 0) {
    return db.query('SELECT * FROM loans WHERE customer_id = ?', [custId], (err, custLons) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ custLons });
    })
  }
  const sql = allPosInvs + ` WHERE posinvoices.id IN (${ids.join(',')}) GROUP BY posinvoices.id`;
  db.query(sql, (err, selectedInvs) => {
    if (err) { console.error(err); return res.status(500); }
    db.query('SELECT * FROM loans WHERE customer_id = ?', [custId], (err, custLons) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ selectedInvs, custLons });
    })
  })
})

// Fetch a pos invoice by ID
app.get('/posinvoices/:id', (req, res) => {
  const invoiceId = Number(req.params.id);
  const sql = `
    SELECT posinvoices.id,
     DATE_FORMAT(posinvoices.newDate, "%Y-%m-%d, %H:%i:%s") AS newDate,
     posinvoices.items,
     posinvoices.itemIds,
     customers.name AS customer_name,
     deliveries.name AS delivery_name,
     posinvoices.total,
     posinvoices.discount,
     posinvoices.netTotal,
     posinvoices.note,
     posinvoices.invStatus,
     posinvoices.totalQuantity,
     posinvoices.customerId,
     posinvoices.deliveryId,
     posinvoices.workerId,
     posinvoices.orders,
     posinvoices.priceLevel,
     posinvoices.computerName
    FROM posinvoices
    JOIN customers ON customers.id = posinvoices.customerId
    JOIN deliveries ON deliveries.id = posinvoices.deliveryId
    JOIN workers ON workers.id = posinvoices.workerId
    WHERE posinvoices.id = ? LIMIT 1`;

  db.query(sql, [invoiceId], (err, result) => {
    if (err) {
      console.error('Error fetching the invoice:', err);
      return res.status(500).json({ error: 'Database error' });
    }

    if (result.length === 0) {
      // No invoice found
      return res.status(404).json({ error: 'Invoice not found' });
    }
    res.json(result[0]);
  });
});

// Update a pos invoice
app.put('/posinvoices/:id', (req, res) => {
  const invoiceId = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE posinvoices SET ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, invoiceId], (err, result) => {
    if (err) {
      console.error('Error updating the pos invoice');
      return res.status(500).send('Internal Server Error');
    }
    res.json(result);
  })
});

// Delete an invoice
app.delete('/posinvoices/:id', async (req, res) => {
  const invoiceId = req.params.id;
  const selSql = `
    SELECT
      invStatus,
      netTotal,
      customerId,
      deliveryId,
      DATE_FORMAT(newDate, "%Y-%m-%d, %H:%i:%s") AS newDate
    FROM posinvoices WHERE id = ?
  `;
  const befDelInv = await dbQuery(selSql, [invoiceId]);
  const inv = befDelInv[0];

  const sql = 'DELETE FROM posinvoices WHERE id = ?';
  const result = await dbQuery(sql, [invoiceId]);

  const { wor } = req.query;
  await addReport('Invoice Deleted', `${inv.invStatus}`, `${inv.newDate}`, wor, invoiceId, inv.customerId, inv.netTotal, inv.deliveryId);

  res.json(result[0]);
});

// Groups:------------

// Fetch all brands
app.get('/brand', (req, res) => {
  const sql = 'SELECT * FROM brand';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all brands:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch brands' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Add a brand
app.post('/brand', (req, res) => {
  const sql = `INSERT INTO brand (name) VALUES (?)`;
  const { name } = req.body;
  db.query(sql, [name], (err, result) => {
    if (err) {
      console.error('Error inserting the brand');
      return res.status(500);
    }
    res.json(result);
  })
})

// Add a brand
app.post('/brand-get', async (req, res) => {
  const sql = `INSERT INTO brand (name) VALUES (?)`;
  const { name } = req.body;
  const { wor } = req.query;

  const addBr = await dbQuery(sql, [name]);

  const brands = await dbQuery('SELECT * FROM brand');

  // await addReport('Brand Added', '', '', wor, addBr.insertId, null, 0, null);
  res.json({ brands });
})

// Delete a brand
app.delete('/brand/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM brand WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting brand:', err);
      return res.status(500).json({ message: 'Failed to delete brand' });
    }
    res.json(result);
  })
})

// Delete a brand
app.delete('/brand-get/:id', async (req, res) => {
  const id = req.params.id;
  const { wor } = req.query;
  const brand = await dbQuery('SELECT * FROM items WHERE brand = ?', [id]);
  if (brand.length !== 0) return res.json({ brand: 'exists' });
  if (id === '0') return res.json({ defId: 0 });

  await dbQuery('DELETE FROM brand WHERE id = ?', [id]);

  const brands = await dbQuery('SELECT * FROM brand');

  // await addReport('Brand Deleted', '', '', wor, id, null, 0, null);
  res.json({ brands });
})

// Update a brand
app.put('/brand/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE brand set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Update a brand
app.put('/brand-check/:id', async (req, res) => {
  const id = req.params.id;
  const { newName, oldVal, wor } = req.query;

  const brands = await dbQuery('SELECT * FROM brand WHERE id != ?', [id]);

  const exists = brands.find(brand => brand.name.toLocaleLowerCase() === newName);
  if (exists) return res.json({ brand: 'exists' })

  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE brand set ${fieldName} = ? WHERE id = ?`

  const result = await dbQuery(sql, [fieldValue, id]);
  // await addReport('Brand Updated', '', `${oldVal},${newName}`, wor, id, null, 0, null);
  res.json(result);
})

// Fetch all models
app.get('/model', (req, res) => {
  const search = `%${req.query.search || ''}%`
  const limit = Number(req.query.limit || 1000000);
  const sql = 'SELECT * FROM model WHERE name LIKE ? ORDER BY id DESC LIMIT ?';
  db.query(sql, [search, limit], (err, result) => {
    if (err) { console.error(err); return res.status(500) }
    res.json(result);
  })
})

// Add a model
app.post('/model', (req, res) => {
  const sql = `INSERT INTO model (name) VALUES (?)`;
  const { model } = req.body;
  db.query(sql, [model], (err, result) => {

    if (err) {
      console.error('Error inserting the model');
      return res.status(500);
    }
    res.json(result);
  })
})

// Add a model
app.post('/model-get', (req, res) => {
  const sql = `INSERT INTO model (name) VALUES (?)`;
  const search = `%${req.query.search || ''}%`;
  const { model } = req.body;
  db.query(sql, [model], (err, result) => {
    if (err) { console.error('Error inserting the model'); return res.status(500); }
    db.query('SELECT * FROM model WHERE name LIKE ? ORDER BY id DESC LIMIT ?', [search, 100], (err, models) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ models });
    })
  })
})

// Delete a model
app.delete('/model/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM model WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting model:', err);
      return res.status(500).json({ message: 'Failed to delete model' });
    }
    res.json(result);
  })
})

// Delete a model
app.delete('/model-get/:id', (req, res) => {
  const id = req.params.id;
  const search = `%${req.query.search || ''}%`
  db.query('SELECT * FROM items WHERE model = ?', [id], (err, model) => {
    if (err) { console.error(err); return res.status(500); }
    if (model.length > 0) return res.json({ model: 'exists' })
    if (id === '0') return res.json({ defId: 0 })
    const sql = 'DELETE FROM model WHERE id = ?';
    db.query(sql, [id], (err, result) => {
      if (err) {
        console.error('Error deleting model:', err);
        return res.status(500).json({ message: 'Failed to delete model' });
      }
      db.query('SELECT * FROM model WHERE name LIKE ? ORDER BY id DESC LIMIT ?', [search, 100], (err, models) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ models });
      })
    })
  })
})

// Update a model
app.put('/model/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE model set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Update a model
app.put('/model-check/:id', (req, res) => {
  const id = req.params.id;
  const newName = req.query.newName;
  db.query('SELECT * FROM model WHERE id != ?', [id], (err, models) => {
    if (err) { console.error(err); return res.status(500); }
    const exists = models.find(model => model.name.toLocaleLowerCase() === newName);
    if (exists) return res.json({ model: 'exists' })
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE model set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  })
})

// Fetch all category
app.get('/category', (req, res) => {
  const sql = 'SELECT * FROM category';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all categories:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch categories' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Add a category
app.post('/category', (req, res) => {
  const sql = `INSERT INTO category (name) VALUES (?)`;
  const { category } = req.body;
  db.query(sql, [category], (err, result) => {
    if (err) {
      console.error('Error inserting the category');
      return res.status(500);
    }
    res.json(result);
  })
})

// Add a category
app.post('/category-get', (req, res) => {
  const sql = `INSERT INTO category (name) VALUES (?)`;
  const { category } = req.body;
  db.query(sql, [category], (err, result) => {
    if (err) {
      console.error('Error inserting the category');
      return res.status(500);
    }
    db.query('SELECT * FROM category', (err, categories) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ categories });
    })
  })
})

// Delete a category
app.delete('/category/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM category WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting category:', err);
      return res.status(500).json({ message: 'Failed to delete category' });
    }
    res.json(result);
  })
})

// Delete a category
app.delete('/category-get/:id', (req, res) => {
  const id = req.params.id;
  db.query('SELECT * FROM items WHERE category = ?', [id], (err, category) => {
    if (err) { console.error(err); return res.status(500); }
    if (category.length > 0) return res.json({ category: 'exists' })
    if (id === '0') return res.json({ defId: 0 })
    const sql = 'DELETE FROM category WHERE id = ?';
    db.query(sql, [id], (err, result) => {
      if (err) {
        console.error('Error deleting category:', err);
        return res.status(500).json({ message: 'Failed to delete category' });
      }
      db.query('SELECT * FROM category', (err, categories) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ categories });
      })
    })
  })
})

// Update a category
app.put('/category/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE category set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    if (err) {
      console.error('Error updating the color');
      return res.status(500).send('Internal Server Error');
    }
    res.json(result);
  });
})

// Update a category
app.put('/category-check/:id', (req, res) => {
  const id = req.params.id;
  const newName = req.query.newName;
  db.query('SELECT * FROM category WHERE id != ?', [id], (err, categories) => {
    if (err) { console.error(err); return res.status(500); }
    const exists = categories.find(category => category.name.toLocaleLowerCase() === newName);
    if (exists) return res.json({ category: 'exists' })
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE category set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      if (err) {
        console.error('Error updating the color');
        return res.status(500).send('Internal Server Error');
      }

      res.json(result);
    });
  })
})

// Update a category
app.put('/category-check-color/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE category set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    if (err) {
      console.error('Error updating the color');
      return res.status(500).send('Internal Server Error');
    }
    db.query('SELECT * FROM category', (err, categories) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ categories });
    })
  });
})

// Fetch all quality
app.get('/quality', (req, res) => {
  const sql = 'SELECT * FROM quality';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all qualities:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch qualities' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Fetch all quality
app.get('/color', (req, res) => {
  const sql = 'SELECT * FROM color';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all colors:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch colors' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Add a quality
app.post('/quality', (req, res) => {
  const sql = `INSERT INTO quality (name) VALUES (?)`;
  const { quality } = req.body;
  db.query(sql, [quality], (err, result) => {
    if (err) {
      console.error('Error inserting the quality');
      return res.status(500);
    }
    res.json(result);
  })
})

// Add a quality
app.post('/quality-get', (req, res) => {
  const sql = `INSERT INTO quality (name) VALUES (?)`;
  const { quality } = req.body;
  db.query(sql, [quality], (err, result) => {
    if (err) {
      console.error('Error inserting the quality');
      return res.status(500);
    }
    db.query('SELECT * FROM quality', (err, qualities) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ qualities });
    })
  })
})

// Add a color
app.post('/color-get', (req, res) => {
  const sql = `INSERT INTO color (name) VALUES (?)`;
  const { color } = req.body;
  db.query(sql, [color], (err, result) => {
    if (err) {
      console.error('Error inserting the color');
      return res.status(500);
    }
    db.query('SELECT * FROM color', (err, colors) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ colors });
    })
  })
})

// Delete a quality
app.delete('/quality/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM quality WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting quality:', err);
      return res.status(500).json({ message: 'Failed to delete quality' });
    }
    res.json(result);
  })
})

// Delete a quality
app.delete('/quality-get/:id', (req, res) => {
  const id = req.params.id;
  db.query('SELECT * FROM items WHERE quality = ?', [id], (err, quality) => {
    if (err) { console.error(err); return res.status(500); }
    if (quality.length > 0) return res.json({ quality: 'exists' })
    if (id === '0') return res.json({ defId: 0 })
    const sql = 'DELETE FROM quality WHERE id = ?';
    db.query(sql, [id], (err, result) => {
      if (err) {
        console.error('Error deleting quality:', err);
        return res.status(500).json({ message: 'Failed to delete quality' });
      }
      db.query('SELECT * FROM quality', (err, qualities) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ qualities });
      })
    })
  })
})

// Delete a color
app.delete('/color-get/:id', (req, res) => {
  const id = req.params.id;
  db.query('SELECT * FROM items WHERE color = ?', [id], (err, color) => {
    if (err) { console.error(err); return res.status(500); }
    if (color.length > 0) return res.json({ color: 'exists' })
    if (id === '0') return res.json({ defId: 0 })
    const sql = 'DELETE FROM color WHERE id = ?';
    db.query(sql, [id], (err, result) => {
      if (err) {
        console.error('Error deleting quality:', err);
        return res.status(500).json({ message: 'Failed to delete quality' });
      }
      db.query('SELECT * FROM color', (err, colors) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ colors });
      })
    })
  })
})

// Update a quality
app.put('/quality/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE quality set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Update a quality
app.put('/quality-check/:id', (req, res) => {
  const id = req.params.id;
  const newName = req.query.newName;
  db.query('SELECT * FROM quality WHERE id != ?', [id], (err, qualities) => {
    if (err) { console.error(err); return res.status(500); }
    const exists = qualities.find(quality => quality.name.toLocaleLowerCase() === newName);
    if (exists) return res.json({ quality: 'exists' })
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE quality set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  })
})

// Update a color
app.put('/color-check/:id', (req, res) => {
  const id = req.params.id;
  const newName = req.query.newName;
  db.query('SELECT * FROM color WHERE id != ?', [id], (err, colors) => {
    if (err) { console.error(err); return res.status(500); }
    const exists = colors.find(color => color.name.toLocaleLowerCase() === newName);
    if (exists) return res.json({ color: 'exists' })
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE color set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  })
})

// Customers:--------------

// Fetching all customers
app.get('/customers', (req, res) => {
  const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, delFee, address, remark, priceLevel FROM customers';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all customers:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch customers' }); // Sends a user-friendly error message
    }
    res.json(result)
  })
})

// Fetching all customers with loans as well
app.get('/customers-Loans', async (req, res) => {
  const { search, custLimit } = req.query;

  let sql = `
    SELECT
      id,
      name,
      phoneNo,
      priceLevel
    FROM customers
  `;

  const prms = [];
  if (search) {
    sql += ` WHERE name LIKE ?`;
    prms.push(`%${search}%`);
  }

  sql += ` LIMIT ?`;

  prms.push(Number(custLimit));

  const customers = await dbQuery(sql, prms);
  const custIds = !customers.length ? -1 : customers.map(c => c.id);

  const sql2 = `SELECT
    l.amount,
    l.customer_id
    FROM loans l
    LEFT JOIN posinvoices ON l.invoiceNum = posinvoices.id
    WHERE l.customer_id IN (${custIds})
  ;`;
  const loans = await dbQuery(sql2);

  res.json({ customers, loans })
})

// Fetching all customers with loans as well
app.get('/customers-Loans-pos', async (req, res) => {
  const { search } = req.query;

  let sql = 'SELECT id, name FROM customers ';

  const prms = [];
  if (search) {
    sql += 'WHERE name LIKE ?';
    prms.push(`%${search}%`);
  }

  sql += 'LIMIT 30';
  const customers = await dbQuery(sql, prms);

  const custIds = !customers.length ? -1 : customers.map(c => c.id);
  const loans = await dbQuery(`SELECT customer_id, amount FROM loans WHERE customer_id IN (${custIds})`);

  res.json({ customers, loans })
})

// Fetch a customer by Id
app.get('/customers/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT * FROM customers WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching the customer')
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(result[0]);
  })
})

app.get('/customersGetProfits/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT * FROM customers WHERE id = ?';
  db.query(sql, [id], (err, customer) => {
    if (err) {
      console.error('Error fetching the customer')
      return res.status(500).json({ error: 'Database error' });
    }
    db.query('SELECT * FROM profits', (err, profits) => {
      if (err) { console.error(err); return res.status * (500); }
      res.json({ customer: customer[0], profits });

    })
  })
})

// Add a customer
app.post('/customers', (req, res) => {
  const { name, phoneNo, address, remark, priceLevel } = req.body;
  const sql = 'INSERT INTO customers (name, phoneNo, address, remark, priceLevel) VALUES ( ?, ?, ?, ?, ?)';
  db.query(sql, [name, phoneNo, address, remark, priceLevel], (err, result) => {
    if (err) {
      console.error('Error inserting the customer');
      return res.status(500);
    }
    res.json(result);
  })
})

app.post('/customers-and-get', (req, res) => {
  const { name, phoneNo, address, remark, priceLevel } = req.body;
  const sql = 'INSERT INTO customers (name, phoneNo, address, remark, priceLevel) VALUES ( ?, ?, ?, ?, ?)';
  db.query(sql, [name, phoneNo, address, remark, priceLevel], (err, result) => {
    if (err) {
      console.error('Error inserting the customer');
      return res.status(500);
    }
    const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, delFee, address, remark, priceLevel FROM customers';
    db.query(sql, (err, customers) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ customers });
    })
  })
})

app.post('/deliveries-and-get', (req, res) => {
  const { name, phoneNo, address } = req.body;
  const sql = 'INSERT INTO deliveries (name, phoneNo, address) VALUES (?, ?, ?)';

  db.query(sql, [name, phoneNo, address], (err, result) => {
    if (err) {
      console.error('Error inserting the delivery');
      return res.status(500);
    }
    const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM deliveries';
    db.query(sql, (err, deliveries) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ deliveries });
    })
  })
})

app.post('/workers-and-get', (req, res) => {
  const { name, phoneNo, address } = req.body;
  const sql = 'INSERT INTO workers (name, phoneNo, address) VALUES (?, ?, ?)';
  db.query(sql, [name, phoneNo, address], (err, result) => {
    if (err) {
      console.error('Error inserting the worker');
      return res.status(500);
    }
    const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM workers ORDER BY dis_order';
    db.query(sql, (err, workers) => {
      if (err) { console.error(err); return res.status(500); }
      res.json({ workers });
    })
  })
})

// Update a customer
app.put('/customers/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE customers set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Update a customer
app.put('/customers-check/:id', (req, res) => {
  const id = req.params.id;
  const name = req.query.name;
  const newVal = req.query.newVal;
  if (name === 'name') {
    const sql99 = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, delFee, address, remark, priceLevel FROM customers WHERE id != ?';
    db.query(sql99, [id], (err, customers) => {
      if (err) {
        console.error('Error fetching all customers:', err); // Logs actual error for debugging
        return res.status(500).json({ message: 'Failed to fetch customers' }); // Sends a user-friendly error message
      }
      const exists = customers.find(customer => customer.name.toLocaleLowerCase() === newVal);
      if (exists) {
        return res.json({ custName: 'exists' })
      }
      const updatedField = req.body;
      const fieldName = Object.keys(updatedField)[0];
      const fieldValue = updatedField[fieldName];
      const sql = `UPDATE customers set ${fieldName} = ? WHERE id = ?`
      db.query(sql, [fieldValue, id], (err, result) => {
        res.json(result);
      });
    })
  } else {
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE customers set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  }
})

// Update a delivery
app.put('/deliveries-check/:id', (req, res) => {
  const id = req.params.id;
  const name = req.query.name;
  const newVal = req.query.newVal;
  if (name === 'name') {
    const sql99 = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM deliveries WHERE id != ?';
    db.query(sql99, [id], (err, deliveries) => {
      if (err) {
        console.error('Error fetching all customers:', err); // Logs actual error for debugging
        return res.status(500).json({ message: 'Failed to fetch customers' }); // Sends a user-friendly error message
      }
      const exists = deliveries.find(delivery => delivery.name.toLocaleLowerCase() === newVal);
      if (exists) {
        return res.json({ delName: 'exists' })
      }
      const updatedField = req.body;
      const fieldName = Object.keys(updatedField)[0];
      const fieldValue = updatedField[fieldName];
      const sql = `UPDATE deliveries set ${fieldName} = ? WHERE id = ?`
      db.query(sql, [fieldValue, id], (err, result) => {
        res.json(result);
      });
    })
  } else {
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE deliveries set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  }
})

// Update a delivery
app.put('/workers-check/:id', (req, res) => {
  const id = req.params.id;
  const name = req.query.name;
  const newVal = req.query.newVal;
  if (name === 'name') {
    const sql99 = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM workers WHERE id != ? ORDER BY dis_order';
    db.query(sql99, [id], (err, workers) => {
      if (err) {
        console.error('Error fetching all workers:', err); // Logs actual error for debugging
        return res.status(500).json({ message: 'Failed to fetch workers' }); // Sends a user-friendly error message
      }
      const exists = workers.find(worker => worker.name.toLocaleLowerCase() === newVal);
      if (exists) {
        return res.json({ workName: 'exists' })
      }
      const updatedField = req.body;
      const fieldName = Object.keys(updatedField)[0];
      const fieldValue = updatedField[fieldName];
      const sql = `UPDATE workers set ${fieldName} = ? WHERE id = ?`
      db.query(sql, [fieldValue, id], (err, result) => {
        res.json(result);
      });
    })
  } else {
    const updatedField = req.body;
    const fieldName = Object.keys(updatedField)[0];
    const fieldValue = updatedField[fieldName];
    const sql = `UPDATE workers set ${fieldName} = ? WHERE id = ?`
    db.query(sql, [fieldValue, id], (err, result) => {
      res.json(result);
    });
  }
})

// Delete a customer
app.delete('/customers/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM customers WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting the customer:', err);
      return res.status(500).json({ message: 'Failed to delete customer' });
    }
    res.json(result);
  })
})

// Delete a customer
app.delete('/customers-checkInv/:id', (req, res) => {
  const custId = req.params.id;
  db.query('SELECT * FROM posinvoices WHERE customerId = ?', [custId], (err, invoice) => {
    if (err) { console.error(err); return res.status(500); }
    if (invoice.length !== 0) return res.json({ invoice: true });
    const sql = 'DELETE FROM customers WHERE id = ?';
    db.query(sql, [custId], (err, result) => {
      if (err) {
        console.error('Error deleting the customer:', err);
        return res.status(500).json({ message: 'Failed to delete customer' });
      }
      db.query('SELECT * FROM customers', (err, customers) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ customers });
      })
    })
  })
})

// Delete a delivery
app.delete('/deliveries-checkInv/:id', (req, res) => {
  const delId = req.params.id;
  db.query('SELECT * FROM posinvoices WHERE deliveryId = ?', [delId], (err, invoice) => {
    if (err) { console.error(err); return res.status(500); }
    if (invoice.length !== 0) return res.json({ invoice: true });
    const sql = 'DELETE FROM deliveries WHERE id = ?';
    db.query(sql, [delId], (err, result) => {
      if (err) {
        console.error('Error deleting the delivery:', err);
        return res.status(500).json({ message: 'Failed to delete delivery' });
      }
      const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM deliveries';
      db.query(sql, (err, deliveries) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ deliveries });
      })
    })
  })
})

// Delete a worker
app.delete('/workers-checkInv/:id', (req, res) => {
  const workId = req.params.id;
  db.query('SELECT * FROM posinvoices WHERE workerId = ?', [workId], (err, invoice) => {
    if (err) { console.error(err); return res.status(500); }
    if (invoice.length !== 0) return res.json({ invoice: true });
    const sql = 'DELETE FROM workers WHERE id = ?';
    db.query(sql, [workId], (err, result) => {
      if (err) {
        console.error('Error deleting the delivery:', err);
        return res.status(500).json({ message: 'Failed to delete delivery' });
      }
      const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM workers ORDER BY dis_order';
      db.query(sql, (err, workers) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ workers });
      })
    })
  })
})

//Loan:------------

// Fetch all loans
app.get('/loans', (req, res) => {
  const sql = `SELECT
  loans.id,
  loans.amount,
  loans.oldAmount,
  loans.invoiceNum,
  DATE_FORMAT(posinvoices.newDate, "%W, %Y-%m-%d %h:%i:%s %p") AS posNowDate,
  DATE_FORMAT(loans.nowDate, "%W, %Y-%m-%d %h:%i:%s %p") AS loanNowDate,
  loans.paidTime,
  loans.note,
  loans.customer_id
  FROM loans LEFT JOIN posinvoices ON loans.invoiceNum = posinvoices.id;`;
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all loans:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch laons' }); // Sends a user-friendly error message
    }
    res.json(result)
  })
})

// Fetch all loans by a specific customer id
app.get('/loans/:id', (req, res) => {
  const sql = `SELECT
  loans.id,
  loans.amount,
  loans.oldAmount,
  loans.invoiceNum,
  DATE_FORMAT(posinvoices.newDate, "%W, %Y-%m-%d %h:%i:%s %p") AS posNowDate,
  DATE_FORMAT(loans.nowDate, "%W, %Y-%m-%d %h:%i:%s %p") AS loanNowDate,
  loans.paidTime,
  loans.note,
  loans.customer_id
  FROM loans LEFT JOIN posinvoices ON loans.invoiceNum = posinvoices.id WHERE loans.customer_id = ?;`;
  const id = req.params.id;
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching all loans:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch laons' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Fetch all loans by a specific customer id
app.get('/loans-SelPosInvs/:id', (req, res) => {
  const searVal = req.query.searVal;
  const spliVal = searVal.split(' ');
  let sql = `
  SELECT
    l.id,
    l.amount,
    l.oldAmount,
    l.invoiceNum,
    DATE_FORMAT(pisInv.newDate, "%W, %Y-%m-%d %h:%i:%s %p") AS posNowDate,
    DATE_FORMAT(l.nowDate, "%W, %Y-%m-%d %h:%i:%s %p") AS loanNowDate,
    l.note,
    l.is_my_loan,
    workers.name,
    pisInv.invStatus
  FROM loans l
  LEFT JOIN posinvoices pisInv ON l.invoiceNum = pisInv.id
  LEFT JOIN workers ON l.worker_id = workers.id
  WHERE l.customer_id = ?`;
  const custId = req.params.id;
  const values = [custId]
  if (searVal !== '') {
    sql += `
    AND EXISTS (
    SELECT 1 FROM positems po
    JOIN items i ON i.id = po.itemId
    WHERE po.pos_id = l.invoiceNum
    `
    spliVal.forEach(term => {
      sql += ` AND i.fullName LIKE ?`;
      values.push(`%${term}%`)
    })
    sql += ` )`
  }
  db.query(sql, values, (err, loans) => {
    if (err) { console.error(err); return res.status(500) }
    const sql = `SELECT id, name FROM workers WHERE id != 4 ORDER BY dis_order`;
    db.query(sql, (err, workers) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ loans, workers });
    })
  })
})

// Fetch all loans by a specific loan id
app.get('/loans-loanId/:id', (req, res) => {
  const sql = `SELECT
  loans.id,
  loans.amount,
  loans.oldAmount,
  loans.invoiceNum,
  DATE_FORMAT(posinvoices.newDate, "%W, %Y-%m-%d %h:%i:%s %p") AS posNowDate,
  DATE_FORMAT(loans.nowDate, "%W, %Y-%m-%d %h:%i:%s %p") AS loanNowDate,
  DATE_FORMAT(loans.paidTime, "%W, %Y-%m-%d %h:%i:%s %p") AS paidTime,
  loans.note,
  loans.customer_id,
  workers.name
  FROM loans
  LEFT JOIN posinvoices ON loans.invoiceNum = posinvoices.id
  LEFT JOIN workers ON loans.resetter = workers.id
  WHERE loans.id = ?;`;
  const id = req.params.id;
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching all loans:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch laons' }); // Sends a user-friendly error message
    }
    res.json(result);
  })
})

// Fetch one loan by its id
app.get('/oneloan/:invoiceNum', (req, res) => {
  const sql = 'SELECT id, amount, invoiceNum, DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate, note, customer_id FROM loans WHERE invoiceNum = ?';
  const id = req.params.invoiceNum;
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching all loans:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch laons' }); // Sends a user-friendly error message
    }
    res.json(result[0]);
  })
})

// Add a loan to a specific customer by id
app.post('/loans', (req, res) => {
  const sql = 'INSERT INTO loans (amount, invoiceNum, note, customer_id) VALUES (?, ?, ?, ?)';
  const { amount, invoiceNum, note, customer_id } = req.body;
  db.query(sql, [amount, invoiceNum, note, customer_id], (err, result) => {
    if (err) {
      console.error('Error inserting the loan');
      return res.status(500);
    }
    res.json(result)
  })
})

// Add a loan to a specific customer by id
app.post('/loans-and-get', async (req, res) => {
  const { amount, wor } = req.query;
  const insSql = 'INSERT INTO loans (amount, invoiceNum, note, customer_id, worker_id) VALUES (?, ?, ?, ?, ?)';
  const { invoiceNum, note, customer_id, worker_id } = req.body;
  const newLoan = await dbQuery(insSql, [amount, invoiceNum, note, customer_id, worker_id]);

  const custid = req.query.curCustId;
  const allCustLoans = await dbQuery(loanEditFilterQry, [custid]);
  const invIds = allCustLoans.map(loan => {
    const invNum = loan.invoiceNum;
    return invNum;
  }).filter(Boolean);

  let sql = `SELECT * FROM posinvoices WHERE id IN (${invIds.join(',')})`;
  const isIdsExists = invIds.length !== 0;
  if (!isIdsExists) sql = 'SELECT * FROM posinvoices WHERE id = -1;';
  const posInvs = await dbQuery(sql);


  await addReport('Loan Added', '', '', wor, newLoan.insertId, customer_id, 0, null);
  res.json({ allCustLoans, posInvs });
})

// Add a loan to a specific customer by id
app.post('/loans-and-get-all', async (req, res) => {
  const custId = req.body.customer_id;
  const custLons = await dbQuery('SELECT * FROM loans WHERE customer_id = ?', [custId]);

  let amount = 0;
  custLons.forEach(loan => amount += Number(loan.amount));
  amount = -amount;
  const insSql = 'INSERT INTO loans (amount, invoiceNum, note, customer_id, worker_id) VALUES (?, ?, ?, ?, ?)';
  const { invoiceNum, note, customer_id, worker_id } = req.body;
  const addLoan = await dbQuery(insSql, [amount, invoiceNum, note, customer_id, worker_id]);

  const custid = req.query.curCustId;
  const allCustLoans = await dbQuery(loanEditFilterQry, [custid]);

  const invIds = allCustLoans.map(loan => {
    const invNum = loan.invoiceNum;
    return invNum;
  }).filter(Boolean);
  let selSql = `SELECT * FROM posinvoices WHERE id IN (${invIds.join(',')})`;
  const isIdsExists = invIds.length !== 0;
  if (!isIdsExists) selSql = 'SELECT * FROM posinvoices WHERE id = -1;';
  const posInvs = await dbQuery(selSql);

  const { wor } = req.query;

  const addedLoan = (await dbQuery('SELECT amount FROM loans WHERE id = ?', [addLoan.insertId]))[0];
  await addReport('All Loans Paid', '', '', wor, addLoan.insertId, custId, addedLoan.amount, null);
  res.json({ allCustLoans, posInvs });
})

app.put('/loans/:id', async (req, res) => {
  const loanId = req.params.id;
  const updatedFields = req.body;
  if (Object.keys(updatedFields).length === 0) {
    return res.status(400).send('No fields provided for update');
  }
  const setClause = Object.keys(updatedFields)
    .map(key => `${key} = ?`)
    .join(', ');
  const values = Object.values(updatedFields);
  values.push(loanId);

  const result = await dbQuery(`UPDATE loans SET ${setClause} WHERE id = ?`, values);
  res.json({ message: 'Loan updated successfully', result });
});

app.put('/loans-worker/:id', async (req, res) => {
  const loanId = req.params.id;
  const updatedFields = req.body;
  if (Object.keys(updatedFields).length === 0) {
    return res.status(400).send('No fields provided for update');
  }
  const setClause = Object.keys(updatedFields)
    .map(key => `${key} = ?`)
    .join(', ');
  const values = Object.values(updatedFields);
  values.push(loanId);

  const result = await dbQuery(`UPDATE loans SET ${setClause} WHERE id = ?`, values);
  res.json({ message: 'Loan updated successfully', result });
});

app.put('/add-check-myLoan', async (req, res) => {
  const { id } = req.query;
  await dbQuery(`UPDATE loans SET is_my_loan = NOT is_my_loan WHERE id = ?`, [id]);

  res.json({ success: true });
  notifyReportChange('Loan checked for iPower', { id });
})

app.put('/loans-amount-note/:id', async (req, res) => {
  const loanId = req.params.id;
  const updatedFields = req.body;
  const setClause = Object.keys(updatedFields)
    .map(key => `${key} = ?`)
    .join(', ');
  const values = Object.values(updatedFields);
  values.push(loanId);

  const result = await dbQuery(`UPDATE loans SET ${setClause} WHERE id = ?`, values);

  const key = Object.keys(updatedFields)[0];
  const { newVal, oldVal, wor, cusId } = req.query;

  const tarLoan = (await dbQuery(`SELECT amount FROM loans WHERE id = ?`, [loanId]))[0];

  if (key === 'amount') {
    await dbQuery('Update reports set amount = ? WHERE subId = ? AND action = ?', [0, loanId, 'Loan Amount Updated']);

    await addReport('Loan Amount Updated', '', `${oldVal},${newVal}`, wor, loanId, cusId, newVal, null);

  }
  else if (key === 'note') await addReport('Loan Note Updated', '', `${oldVal},${newVal}`, wor, loanId, cusId, tarLoan.amount, null);

  res.json({ message: 'Loan updated successfully', result });
});

// Delete a loan by the loan id
app.delete('/loans/:id', (req, res) => {
  const loanId = req.params.id;
  const sql = 'DELETE FROM loans WHERE id = ?';
  db.query(sql, [loanId], (err, result) => {
    if (err) {
      console.error('Error deleting the loan:', err);
      return res.status(500).json({ message: 'Failed to delete loan' });
    }
    res.json(result);
  })
})

// Delete a loan by the loan id
app.delete('/loans-and-get/:id', async (req, res) => {
  const loanId = req.params.id;
  const currLoan = await dbQuery('SELECT amount, DATE_FORMAT(nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate FROM loans WHERE id = ?', [loanId]);

  await dbQuery('DELETE FROM loans WHERE id = ?', [loanId]);

  const custid = req.query.curCustId;

  const allCustLoans = await dbQuery(loanEditFilterQry, [custid]);

  const invIds = allCustLoans.map(loan => {
    const invNum = loan.invoiceNum;
    return invNum;
  }).filter(Boolean);

  let sql = `SELECT * FROM posinvoices WHERE id IN (${invIds.join(',')})`;
  const isIdsExists = invIds.length !== 0;
  if (!isIdsExists) sql = 'SELECT * FROM posinvoices WHERE id = -1;'
  const posInvs = await dbQuery(sql);

  const { wor, curCustId } = req.query;
  await addReport('Loan Deleted', `${currLoan[0].nowDate}`, '', wor, loanId, curCustId, currLoan[0].amount, null);

  res.json({ allCustLoans, posInvs });
})

// Delete a loan by the loan id
app.delete('/loans-selectedOnes', async (req, res) => {
  const ids = JSON.parse(req.query.ids);
  const befDelSelectedLoans = await dbQuery(`SELECT amount FROM loans WHERE id in (${ids.join(',')})`);

  const delSql = `DELETE FROM loans WHERE id in (${ids.join(',')})`;

  await dbQuery(delSql, [ids]);

  const custid = req.query.curCustId;
  const allCustLoans = await dbQuery(loanEditFilterQry, [custid]);

  const invIds = allCustLoans.map(loan => {
    const invNum = loan.invoiceNum;
    return invNum;
  }).filter(Boolean);
  let sql = `SELECT * FROM posinvoices WHERE id IN (${invIds.join(',')})`;
  const isIdsExists = invIds.length !== 0;
  if (!isIdsExists) sql = 'SELECT * FROM posinvoices WHERE id = -1;';
  const posInvs = await dbQuery(sql);

  const { wor } = req.query;
  let amount = 0;
  befDelSelectedLoans.forEach(i => amount += Number(i.amount));
  await addReport('Selected Loans Deleted', '', '', wor, null, custid, amount, null);

  res.json({ allCustLoans, posInvs });
})


// Delete all loans from a specific customer
app.delete('/totalLoans/:id', async (req, res) => {
  const customerId = req.params.id;

  const befDelLoans = await dbQuery('SELECT amount FROM loans WHERE customer_id = ?', [customerId]);

  await dbQuery('DELETE FROM loans WHERE customer_id = ?', [customerId]);

  const custid = customerId;
  const allCustLoans = await dbQuery(loanEditFilterQry, [custid]);

  const invIds = allCustLoans.map(loan => {
    const invNum = loan.invoiceNum;
    return invNum;
  }).filter(Boolean);

  let sql = `SELECT * FROM posinvoices WHERE id IN (${invIds.join(',')});`;
  const isIdsExists = invIds.length !== 0;
  if (!isIdsExists) sql = 'SELECT * FROM posinvoices WHERE id = -1;';
  const posInvs = await dbQuery(sql);

  const { wor } = req.query;
  let amount = 0;
  befDelLoans.forEach(i => amount += Number(i.amount));
  await addReport('All Loans Deleted', '', '', wor, null, customerId, amount, null);

  res.json({ allCustLoans, posInvs });
})

// API route to export items to Excel
app.post("/export-excel", async (req, res) => {
  let rows = req.body.rows;
  const buyPrice = req.query.hiddingBuyPrice === 'true';
  const excSelectVal = req.query.excSelectVal;
  const [customer, order, group, jard] = [excSelectVal === 'Customer', excSelectVal === 'Order', excSelectVal === 'Group', excSelectVal === 'Jard'];
  // Create a new workbook and worksheet
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Stock Items");
  // Add headers with styling
  let headers = [
    "Id", "SKU", "Box ID", "Brand", "Model", "Color",
    "Category", "Quality", "Quantity.", "Buy Price",
  ];
  !buyPrice ? headers = headers.filter(h => h !== 'Buy Price') : '';
  customer ? headers = headers.filter(h => h !== 'Id' && h !== 'SKU' && h !== 'Box ID' && h !== 'Quantity') : '';
  order ? headers = headers.filter(h => h !== 'SKU' && h !== 'Box ID' && h !== 'Price One' && h !== 'Price Two' && h !== 'Price Three' && h !== 'Price Five' && h !== 'Price Six' && h !== 'Price Sevin') : '';
  group ? headers = headers.filter(h => h === 'Brand' || h === 'Model' || h === 'Category' || h === 'Quality' || h === 'Price Four') : '';
  jard ? headers = headers.filter(h => h === 'Id' || h === 'Box ID' || h === 'Brand' || h === 'Model' || h === 'Category' || h === 'Quality' || h === 'Quantity') : '';
  const priceVal = req.query.priceVal;
  if (priceVal !== 'All' && priceVal !== '') { headers.push(priceVal); }
  else if (priceVal === 'All') headers.push('Price One', 'Price Two', 'Price Three', 'Price Four', 'Price Five', 'Price Six', 'Price Sevin');
  if (order) headers.push('Quantity', 'RMB Price');
  order ? headers.push('Discription') : '';
  const headerRow = worksheet.addRow(headers);;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "1da355" }, // Green background
    };
    cell.font = { bold: true, color: { argb: "FFFFFF" }, size: 13 }; // White text
    cell.alignment = { horizontal: "center" }; // Center text horizontally
  });
  // Add rows dynamically from the data received from frontend
  const maxDiscLetterLength = [];
  rows.forEach(item => {
    const rowData = [];
    !customer && !order && !group && !jard ? rowData.push(item.id, item.sku, item.boxId) : '';
    order || jard ? rowData.push(item.id) : '';
    jard ? rowData.push(item.boxId) : '';
    rowData.push(
      item.brand,
      item.model,
      item.color,
      item.category,
      item.quality,
    )
    !customer && !group ? rowData.push(item.quantity) : '';
    buyPrice ? rowData.push(Number(item.buyPrice * 1000).toLocaleString()) : '';
    priceVal === 'Price One' ? rowData.push(Number(item.priceOne * 1000).toLocaleString()) : '';
    priceVal === 'Price Two' ? rowData.push(Number(item.priceTwo * 1000).toLocaleString()) : '';
    priceVal === 'Price Three' ? rowData.push(Number(item.priceThree * 1000).toLocaleString()) : '';
    priceVal === 'Price Four' ? rowData.push(Number(item.priceFour * 1000).toLocaleString()) : '';
    priceVal === 'Price Five' ? rowData.push(Number(item.priceFive * 1000).toLocaleString()) : '';
    priceVal === 'Price Six' ? rowData.push(Number(item.priceSix * 1000).toLocaleString()) : '';
    priceVal === 'Price Sevin' ? rowData.push(Number(item.priceSevin * 1000).toLocaleString()) : '';
    priceVal === 'All' ? rowData.push(
      Number(item.priceOne * 1000).toLocaleString(),
      Number(item.priceTwo * 1000).toLocaleString(),
      Number(item.priceThree * 1000).toLocaleString(),
      Number(item.priceFour * 1000).toLocaleString(),
      Number(item.priceFive * 1000).toLocaleString(),
      Number(item.priceSix * 1000).toLocaleString(),
      Number(item.priceSevin * 1000).toLocaleString(),
    ) : '';
    order ? rowData.push('', '') : '';
    order ? maxDiscLetterLength.push(item.discription.length) : '';
    order ? rowData.push(item.discription === 'null' ? '' : item.discription) : '';
    const row = worksheet.addRow(rowData);
    const ordQntcColuIndex = headers.indexOf('Quantity') + 1;
    const RMBColuIndex = headers.indexOf('RMB Price') + 1;
    const discColuIndex = headers.indexOf('Discription') + 1;
    row.eachCell((cell) => {
      cell.font = { bold: true, size: 13 };
      cell.alignment = { horizontal: "center" };
      order ? row.getCell(ordQntcColuIndex).font = { color: { argb: '00B0F0' }, bold: true, size: 13 } : '';
      order ? row.getCell(RMBColuIndex).font = { color: { argb: '00B050' }, bold: true, size: 13 } : '';
      order ? row.getCell(discColuIndex).alignment = { horizontal: "start" } : '';
    });
  });
  worksheet.getColumn(1).width = 10; // Increase width of the Model column
  worksheet.getColumn(2).width = 15;
  worksheet.getColumn(3).width = 17;
  worksheet.getColumn(4).width = 25;
  worksheet.getColumn(5).width = 17;
  worksheet.getColumn(6).width = 18;
  worksheet.getColumn(7).width = 12;
  worksheet.getColumn(8).width = 15;
  worksheet.getColumn(9).width = 15;
  worksheet.getColumn(10).width = 15;
  worksheet.getColumn(11).width = 15;
  worksheet.getColumn(12).width = 15;
  worksheet.getColumn(13).width = 15;
  worksheet.getColumn(14).width = 15;
  worksheet.getColumn(15).width = 15;
  worksheet.getColumn(16).width = 15;
  const discColuIndex = headers.indexOf('Discription') + 1;
  let maxNum = Math.max(...maxDiscLetterLength);
  if (maxNum === 4) maxNum = 11;
  order ? worksheet.getColumn(discColuIndex).width = maxNum * 1.2 : '';
  if (order) { worksheet.getColumn(3).width = 35; worksheet.getColumn(5).width = 22; };
  // Send Excel file as a response
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=items.xlsx");
  if (order) {
    db.query('SELECT * FROM exctransl', async (err, transls) => {
      if (err) { console.error(err); return res.status(500) }
      transls.forEach(transl => {
        if (transl.ifState === '') return;
        worksheet.eachRow((row) => {
          const matches = transl.ifState.split('-');
          const matchText = matches.every(term => row.values.includes(term));
          if (matchText) {
            const index = row.values.findIndex(v => v && v.toString().trim() === transl.changeStat);
            if (index !== -1) row.getCell(index).value = transl.afterChangeStat;
          }
        });
      })
      await workbook.xlsx.write(res);
      res.end();
    })
  } else {
    await workbook.xlsx.write(res);
    res.end();
  }
});

// deliveries:--------------

// Fetching all deliveries
app.get('/deliveries', (req, res) => {
  const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM deliveries';
  db.query(sql, (err, deliveries) => {
    if (err) {
      console.error('Error fetching all deliveries:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch deliveries' }); // Sends a user-friendly error message
    }
    res.json({ deliveries })
  })
})

// Fetch a delivery by Id
app.get('/deliveries/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT * FROM deliveries WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching the delivery')
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(result[0]);
  })
})

// Add a delivery
app.post('/deliveries', (req, res) => {
  const { name, phoneNo, address } = req.body;
  const sql = 'INSERT INTO deliveries (name, phoneNo, address) VALUES (?, ?, ?)';
  db.query(sql, [name, phoneNo, address], (err, result) => {
    if (err) {
      console.error('Error inserting the customer');
      return res.status(500);
    }
    res.json(result);
  })
})

// Update a delivery
app.put('/deliveries/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE deliveries set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Delete a delivery
app.delete('/deliveries/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM deliveries WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting the customer:', err);
      return res.status(500).json({ message: 'Failed to delete customer' });
    }
    res.json(result);
  })
})

// Workers:--------------

// Fetching all workers
app.get('/workers', (req, res) => {
  const sql = 'SELECT id, DATE_FORMAT(dateTime, "%Y-%m-%d, %H:%i:%s") AS dateTime, name, phoneNo, address FROM workers ORDER BY dis_order';
  db.query(sql, (err, result) => {
    if (err) {
      console.error('Error fetching all workers:', err); // Logs actual error for debugging
      return res.status(500).json({ message: 'Failed to fetch workers' }); // Sends a user-friendly error message
    }
    res.json(result)
  })
})

// Fetch a worker by Id
app.get('/workers/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT * FROM workers WHERE id = ? ORDER BY dis_order';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error fetching the worker')
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(result[0]);
  })
})

// Add a worker
app.post('/workers', (req, res) => {
  const { name, phoneNo, address } = req.body;
  const sql = 'INSERT INTO workers (name, phoneNo, address) VALUES (?, ?, ?)';
  db.query(sql, [name, phoneNo, address], (err, result) => {
    if (err) {
      console.error('Error inserting the worker');
      return res.status(500);
    }
    res.json(result);
  })
})

// Update a worker
app.put('/workers/:id', (req, res) => {
  const id = req.params.id;
  const updatedField = req.body;
  const fieldName = Object.keys(updatedField)[0];
  const fieldValue = updatedField[fieldName];
  const sql = `UPDATE workers set ${fieldName} = ? WHERE id = ?`
  db.query(sql, [fieldValue, id], (err, result) => {
    res.json(result);
  });
})

// Delete a worker
app.delete('/workers/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM workers WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('Error deleting the worker:', err);
      return res.status(500).json({ message: 'Failed to delete worker' });
    }
    res.json(result);
  })
})

// add a profit
app.post('/addProfit', (req, res) => {
  const sql = `INSERT INTO profits (price, start, end, proAmount, disOrder) VALUES (?, ?, ?, ?, ?)`;
  const priVal = req.query.priVal;
  let disOrder = req?.query?.disOrder;
  disOrder = disOrder === 'undefined' ? 1000000 : disOrder;
  db.query(sql, [priVal, 0, 0, 0, disOrder], (err) => {
    if (err) { console.error(err); return res.status(500); }
    db.query('SELECT * FROM profits WHERE price = ? ORDER BY disOrder;', [priVal], (err, profits) => {
      if (err) { console.error(err); return res.status(500); }
      let ind = 0;
      const cases = profits.map(profit => {
        const str = `WHEN ${profit.id} THEN ${ind}`;
        ind++;
        return str;
      }).join(' ');
      const ids = profits.map(profit => profit.id);
      const sql = `UPDATE profits SET disOrder = CASE id ${cases} END WHERE id IN (${ids.join(',')})`;
      db.query(sql, (err) => {
        if (err) { console.error(err); return res.status(500); }
        res.json({ profits })
      })
    })
  })
})

// fetch all profits
app.get('/getProfits', (req, res) => {
  const newVal = req.query.price;
  let sql = 'SELECT * FROM profits';
  if (newVal && newVal !== 'All') sql += ' WHERE price = ? ORDER BY disOrder;';
  else { sql += ' ORDER BY disOrder;' }
  db.query(sql, [newVal], (err, profits) => {
    if (err) { console.error(err); return res.status(500); }
    res.json({ profits })
  })
})

// delete a profit
app.delete('/deleteProfits/:id', (req, res) => {
  const id = req.params.id;
  db.query('DELETE FROM profits WHERE id = ?', [id], (err) => {
    if (err) { console.error(err); return res.status(500); }
    res.json({ success: true });
  })
})

// Update a profit
app.put('/updateProfit', (req, res) => {
  const updAm = JSON.parse(req.query.updatedAmounts);
  const dbUpdateFields = `start = ${updAm.start}, end = ${updAm.end}, proAmount = ${updAm.proAmount}`;
  const id = req.query.id;
  db.query(`UPDATE profits SET ${dbUpdateFields} WHERE id = ?`, [id], (err) => {
    if (err) { console.error(err); return res.status(500); }
    res.json({ success: true });
  })
})

function queryAsyncNeed(sql, params) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, result) => {
      if (err) return reject(err);
      resolve(result);
    });
  });
}

function queryAsync(sql, values = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, values, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

app.get('/payLoan/:id', async (req, res) => {
  const id = req.params.id;
  const loan = await dbQuery('SELECT * FROM loans WHERE id = ?', [id]);

  const amount = loan[0].amount;
  const oldAmount = loan[0].oldAmount;
  const resetter = req.query.resetter;
  const checkBox = req.query.checkBox === 'true';
  if (checkBox && Number(amount) === 0) return res.json({ success: 'already paid', loan: loan[0] });
  else if (!checkBox && Number(oldAmount) === 0) return res.json({ success: 'already canceled', loan: loan[0] });

  let sql = `UPDATE loans SET resetter = ?, amount = ?, oldAmount = ?${checkBox ? `, paidTime = '${dateTime()}'` : ''} WHERE id = ?;`;
  await dbQuery(sql, [resetter, oldAmount, amount, id]);

  const loans = await dbQuery('SELECT * FROM loans WHERE id = ?', [id]);

  const { wor, cusId } = req.query;
  if (checkBox) await addReport('Loan Paid', '', '', wor, id, cusId, amount, null)
  else await addReport('Loan Paid Canceled', '', '', wor, id, cusId, oldAmount, null);

  res.json({ loan: loans[0], success: true })
})

function dateTime() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

app.get('/check-item-qnt', (req, res) => {
  db.query(filtItemsQuery, (err, allItems) => {
    if (err) { console.error(err); return res.status(500); }
    const sql = `SELECT
    stockentinvs.id,
    DATE_FORMAT(stockentinvs.nowDate, "%Y-%m-%d, %H:%i:%s") AS nowDate,
    stockentinvs.sku,
    stockentinvs.invStatus,
    stockentinvs.remark,
    JSON_ARRAYAGG(JSON_OBJECT(
      'id', stockitems.id,
      'inv_id', stockitems.inv_id,
      'itemId', stockitems.itemId,
      'quantity', stockitems.quantity,
      'lastQuantity', stockitems.lastQuantity,
      'buyPrice', stockitems.buyPrice
    )) AS items
    FROM stockentinvs
    LEFT JOIN stockitems ON stockitems.inv_id = stockentinvs.id
    WHERE stockentinvs.invStatus != 'Pending'
    GROUP BY stockentinvs.id
    `
    db.query(sql, (err, stockInvs) => {
      if (err) { console.error(err); return res.status(500); }
      const missiQntItmes = [];
      for (const i of allItems) {
        const id = i.id;
        const filtStInvs = stockInvs.filter(inv =>
          inv.items.some(item => item.itemId === id && item.lastQuantity !== 0));
        let totalStQnt = 0;
        for (const inv of filtStInvs) {
          const tarI = inv.items.find(item => item.itemId === id);
          totalStQnt += tarI.lastQuantity;
        }
        const tabI = allItems.find(i => i.id === id);
        if (totalStQnt !== tabI.quantity) {
          const itemName = `${i.brand_name} ${i.model_name} ${i.color_name} ${i.category_name} ${i.quality_name}`;
          missiQntItmes.push({ id, itemName, totalStQnt })
        }
      }
      const cases = missiQntItmes.map(i => `WHEN ${i.id} THEN ${i.totalStQnt}`).join(' ');
      let ids = missiQntItmes.map(i => i.id);
      if (ids.length === 0) return res.json({ missiQntItmes });
      const sql = `UPDATE items SET quantity = CASE id ${cases} END WHERE id IN (${ids})`;
      if (req.query.update === 'true') {
        db.query(sql, (err) => {
          if (err) { console.error(err); return res.status(500) }
          res.json({ missiQntItmes: 'All Updated' });
        })
      } else { res.json({ missiQntItmes }) }
    })
  })
})

app.get('/stockentinvs-stItems', (req, res) => {
  db.query(stockAndStockItemsQry(false), (err, stInvs) => {
    if (err) { console.error(err); return res.status(500); }
    res.json({ stInvs })
  })
})

app.get('/stockentinvs-stItems/:id', (req, res) => {
  const invId = req.params.id;
  db.query(posInvQuery, [invId], (err, inv) => {
    if (err) { console.error(err); return res.status(500); }
    res.json({ inv: inv[0] })
  })
})

app.post('/add-transl', (req, res) => {
  const sql = `INSERT INTO exctransl (ifState, changeStat, afterChangeStat) VALUES ('', '', '')`;
  db.query(sql, (err) => {
    if (err) { console.error(err); return res.status(500) }
    db.query('SELECT * FROM exctransl', (err, transls) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ transls })
    })
  })
})

app.get('/get-transls', (req, res) => {
  db.query('SELECT * FROM exctransl', (err, transls) => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ transls })
  })
})

app.put('/update-transl', (req, res) => {
  const { ifState, changeStat, afterChangeStat } = req.body;
  const id = req.query.id;
  const sql = 'UPDATE exctransl SET ifState = ?, changeStat = ?, afterChangeStat = ? WHERE id = ?';
  db.query(sql, [ifState, changeStat, afterChangeStat, id], (err) => {
    if (err) { console.error(err); return res.status(500) }
    res.json()
  })
})

app.delete('/del-transls', (req, res) => {
  const id = req.query.id;
  db.query('DELETE FROM exctransl WHERE id = ?', [id], (err) => {
    if (err) { console.error(err); return res.status(500) }
    res.json()
  })
})

app.get('/select1', (req, res) => {
  res.json({ success: true })
})

app.get('/get-item-name', (req, res) => {
  const sql = `SELECT
  i.id,
  b.name AS brand_name,
  m.name AS model_name,
  c.name AS category_name,
  q.name AS quality_name,
  i.quantity,
  i.buyPrice,
  i.priceOne,
  i.display_order,
  i.changingId,
  i.SKU,
  i.boxId,
  i.disable,
  i.noExcel,
  i.discription,
  c.circle_ball AS ball
  FROM items i
  JOIN brand b ON i.brand = b.id
  JOIN model m ON i.model = m.id
  JOIN category c ON i.category = c.id
  JOIN quality q ON i.quality = q.id
  ORDER BY i.display_order`;
  db.query(sql, (err, items) => {
    if (err) { console.error(err); return res.status(500) }
    res.json(items)
  })
})

app.get('/get-img_url/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT BG FROM color WHERE id = ?';
  db.query(sql, [id], (err, color) => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ color: color[0] })
  })
})
app.get('/upd-img_url/:id', (req, res) => {
  const id = req.params.id;
  const newUrl = req.query.newUrl;
  const sql = 'UPDATE color set BG = ? WHERE id = ?';
  db.query(sql, [newUrl, id], err => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ success: true })
  })
})

app.get('/items-filter-byName', (req, res) => {
  const searVal = req.query.searVal;
  const vals = [];
  let sql = `Select
    i.id,
    i.disable,
    i.noExcel,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name)
    AS name
    FROM items i
    JOIN brand b ON i.brand = b.id
    JOIN model m ON i.model = m.id
    JOIN color cl ON i.color = cl.id
    JOIN category c ON i.category = c.id
    JOIN quality q ON i.quality = q.id
    WHERE 1=1
  `;
  if (searVal !== '') {
    const splitted = searVal.split(' ');
    splitted.forEach(term => {
      sql += ` AND fullName LIKE ?`;
      vals.push(`%${term}%`);
    })
  }
  sql += ' ORDER BY display_order LIMIT 300';
  db.query(sql, vals, (err, filtItems) => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ filtItems })
  })
})

app.post('/add-related-item', (req, res) => {
  let { main_item, relatedProds, type, searVal, typeVal } = req.body;
  const relProdsJson = JSON.stringify(relatedProds);
  let checked = 1;
  let sql = `INSERT INTO relprods (main_item, relatedIds, ${type})
  VALUES (?, ?, ?)`;

  if (type === 'All') {
    type = 'same_pri, same_buy_Pri, universal';
    checked = [1, 1, 1];
    const sql = `INSERT INTO relprods (main_item, relatedIds, ${type}) VALUES (?, ?, ?, ?, ?)`;
    db.query(sql, [main_item, relProdsJson, ...checked], err => {
      if (err) { console.error(err); return res.status(500) }
      getAllRelProds(res, searVal, typeVal)
    });
    return;
  }
  // For single type
  db.query(sql, [main_item, relProdsJson, checked], err => {
    if (err) { console.error(err); return res.status(500) }
    getAllRelProds(res, searVal, typeVal)
  })
})

function getAllRelProds(res, searVal, typeVal) {
  let sql = `SELECT
    r.id,
    r.main_item,
    r.relatedIds,
    r.same_pri,
    r.same_buy_Pri,
    r.universal,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS name
    FROM relprods r
    LEFT JOIN items i ON i.id = r.main_item
    LEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN model m ON m.id = i.model
    LEFT JOIN color cl ON cl.id = i.color
    LEFT JOIN category c ON c.id = i.category
    LEFT JOIN quality q ON q.id = i.quality
    WHERE 1=1
  `;
  const vals = [];
  if (searVal.trim() !== '') {
    const spliVal = searVal.split(' ');
    sql += ' AND (';
    sql += spliVal.map(() => `CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name)
    LIKE ?`).join(' AND ');
    sql += ')';
    spliVal.forEach(val => vals.push(`%${val}%`));
  }
  if (typeVal === 'Same Price') typeVal = 'same_pri';
  else if (typeVal === 'Same Buy Price') typeVal = 'same_buy_Pri';
  else if (typeVal === 'Universal') typeVal = 'universal';
  if (typeVal !== 'All') {
    sql += ` AND r.${typeVal} = ?`;
    vals.push(1)
  }
  sql += ' ORDER BY r.id DESC';
  db.query(sql, vals, async (err, relProds) => {
    if (err) { console.error(err); return res.status(500).end() }
    // Collect all relatedIds
    let allIds = [];
    relProds.forEach(rp => {
      try {
        const ids = typeof rp.relatedIds === 'string' ? JSON.parse(rp.relatedIds) : rp.relatedIds;
        allIds = allIds.concat(ids);
        rp.relatedIds = ids;
      } catch {
        rp.relatedIds = [];
      }
    });
    allIds = [...new Set(allIds.map(Number))]; // Unique IDs

    if (allIds.length === 0) return res.json({ relProds });

    // Fetch all related items
    const sql = `SELECT
    i.id,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS fName,
    m.name,
    i.display_order AS dis_or
    FROM items i
    LEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN model m ON m.id = i.model
    LEFT JOIN color cl ON cl.id = i.color
    LEFT JOIN category c ON c.id = i.category
    LEFT JOIN quality q ON q.id = i.quality
    WHERE i.id IN (${allIds.join(',')})
    `;

    db.query(sql, (err, items) => {
      if (err) { console.error(err); return res.status(500).end() }
      // Map items by id for quick lookup
      const itemsMap = {};
      items.forEach(item => { itemsMap[item.id] = item; });

      // Replace relatedIds with item objects
      relProds.forEach(rp => {
        rp.relatedItems = rp.relatedIds.map(id => itemsMap[id]).filter(Boolean);
        delete rp.relatedIds; // Optional: remove raw ids
      });
      res.json({ relProds });
    }
    );
  });
}

function getOneRelProds(res, id) {
  const sql = `SELECT
    r.id,
    r.main_item,
    r.relatedIds,
    r.same_pri,
    r.same_buy_Pri,
    r.universal,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS name
    FROM relprods r
    LEFT JOIN items i ON i.id = r.main_item
    LEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN model m ON m.id = i.model
    LEFT JOIN color cl ON cl.id = i.color
    LEFT JOIN category c ON c.id = i.category
    LEFT JOIN quality q ON q.id = i.quality
    WHERE r.id = ?
  `;
  db.query(sql, [id], async (err, relProd) => {
    if (err) { console.error(err); return res.status(500).end() }
    // Collect all relatedIds
    let allIds = [];
    relProd.forEach(rp => {
      try {
        const ids = typeof rp.relatedIds === 'string' ? JSON.parse(rp.relatedIds) : rp.relatedIds;
        allIds = allIds.concat(ids);
        rp.relatedIds = ids;
      } catch {
        rp.relatedIds = [];
      }
    });
    allIds = [...new Set(allIds.map(Number))]; // Unique IDs

    if (allIds.length === 0) return res.json({ relProds: relProd });

    // Fetch all related items
    const sql = `SELECT
    i.id,
    CONCAT(b.name, ' ', m.name, ' ', cl.name, ' ', c.name, ' ', q.name) AS fName,
    m.name,
    i.display_order AS dis_or
    FROM items i
    LEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN model m ON m.id = i.model
    LEFT JOIN color cl ON cl.id = i.color
    LEFT JOIN category c ON c.id = i.category
    LEFT JOIN quality q ON q.id = i.quality
    WHERE i.id IN (${allIds.join(',')})
    `;

    db.query(sql, (err, items) => {
      if (err) { console.error(err); return res.status(500).end() }
      // Map items by id for quick lookup
      const itemsMap = {};
      items.forEach(item => { itemsMap[item.id] = item; });

      // Replace relatedIds with item objects
      relProd.forEach(rp => {
        rp.relatedItems = rp.relatedIds.map(id => itemsMap[id]).filter(Boolean);
        delete rp.relatedIds; // Optional: remove raw ids
      });
      res.json({ relProd: relProd[0] });
    }
    );
  });
}

app.get('/get-rel-items', (req, res) => {
  const searVal = req.query.searVal;
  const typeVal = req.query.typeVal;
  getAllRelProds(res, searVal, typeVal);
})

app.get('/delete-rel-prod', (req, res) => {
  let sql = `DELETE FROM relprods WHERE id = ?`;
  db.query(sql, [req.query.id], err => {
    if (err) { console.error(err); return res.status(500) }
    const searVal = req.query.searVal;
    const typeVal = req.query.typeVal;
    getAllRelProds(res, searVal, typeVal);
  })
})

app.get('/update-rel-prod', (req, res) => {
  const itemId = req.query.itemId;
  const mainId = req.query.mainId;
  const sql = `SELECT 1 FROM relprods WHERE main_item = ?`;
  db.query(sql, [mainId], (err, result) => {
    if (err) { console.error(err); return res.status(500) }
    if (result.length !== 0) return res.json({ exists: true })

    const sql = `SELECT relatedIds FROM relprods WHERE id = ?`;
    db.query(sql, [itemId], (err, relProd) => {
      if (err) { console.error(err); return res.status(500) }
      const relatedIds = relProd[0].relatedIds;
      if (relatedIds.includes(mainId)) return res.json({ both: true })
      const sql = `
        UPDATE relprods
        SET main_item = ?
        WHERE id = ?
      `;
      db.query(sql, [mainId, itemId], (err) => {
        if (err) { console.error(err); return res.status(500) }
        const searVal = req.query.searVal;
        const typeVal = req.query.typeVal;
        getAllRelProds(res, searVal, typeVal);
      })
    })
  })
})

app.get('/add-related-to-prod', (req, res) => {
  const clickedItemId = req.query.clickedItemId;
  const addedItemId = req.query.addedItemId;
  const sql = `SELECT main_item, relatedIds FROM relprods WHERE id = ?`;
  db.query(sql, [clickedItemId], (err, prod) => {
    if (err) { console.error(err); return res.status(500) }
    prod = prod[0];
    if (prod.main_item === Number(addedItemId)) return res.json({ both: true });
    const relItExists = prod.relatedIds.includes(addedItemId);
    if (relItExists) return res.json({ exists: true });

    prod.relatedIds.push(addedItemId);
    const JsStrIds = JSON.stringify(prod.relatedIds);
    const sql = `
    UPDATE relprods
    SET relatedIds = ?
    WHERE id = ?`
    db.query(sql, [JsStrIds, clickedItemId], (err) => {
      if (err) { console.error(err); return res.status(500) }
      const searVal = req.query.searVal;
      const typeVal = req.query.typeVal;
      getAllRelProds(res, searVal, typeVal);
    })
  })
})

app.get('/delete-rel-item', (req, res) => {
  const prodId = req.query.prodId;
  const deletedId = req.query.deletedId;
  const sql = `SELECT relatedIds FROM relprods WHERE id = ?`;
  db.query(sql, [prodId], (err, relProd) => {
    if (err) { console.error(err); return res.status(500) }
    const updatedRelatedIds = relProd[0].relatedIds.
      filter(n => n !== deletedId);
    const sql = `
      UPDATE relprods
      SET relatedIds = ?
      WHERE id = ?
    `;
    db.query(sql, [JSON.stringify(updatedRelatedIds), prodId], (err) => {
      if (err) { console.error(err); return res.status(500) }
      const searVal = req.query.searVal;
      const typeVal = req.query.typeVal;
      getAllRelProds(res, searVal, typeVal);
    })
  })
})

app.get('/get-one-rel-items', (req, res) => {
  const id = req.query.id
  getOneRelProds(res, id);
})

app.get('/update-rel-type', (req, res) => {
  const id = req.query.id;
  const type = req.query.type;
  sql = `SELECT ${type} FROM relprods WHERE id = ?`;
  db.query(sql, [id], (err, prod) => {
    if (err) { console.error(err); return res.status(500) }
    prod = prod[0];
    const switchType = prod[type] === 0 ? 1 : 0;
    const sql = `UPDATE relprods SET ${type} = ? WHERE id = ?`;
    db.query(sql, [switchType, id], (err) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ success: true })
    })
  })
})

app.get('/fetch-item-fullName', (req, res) => {
  const id = req.query.id;
  const sql = `
    SELECT
    i.universal_id
    FROM items i
    LEFT JOIN brand b ON b.id = i.brand
    LEFT JOIN model m ON m.id = i.model
    LEFT JOIN color cl ON cl.id = i.color
    LEFT JOIN category c ON c.id = i.category
    LEFT JOIN quality q ON q.id = i.quality
    WHERE i.id = ?
  `;
  db.query(sql, [id], (err, item) => {
    if (err) { console.error(err); return res.status(500) }
    item = item[0];
    res.json({ item })
  })
})

app.get('/stock-totals', (req, res) => {
  const sql = `SELECT inv_id, quantity, buyPrice FROM stockitems`;
  db.query(sql, (err, stItems) => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ stItems });
  })
})

app.get('/update-unis', (req, res) => {
  const sql = `
  SELECT id, universal_id, fullName AS F, changingId, disable FROM items
  WHERE discription LIKE '%=%' AND changingId IS NOT NULL
  AND fullName LIKE '%shasha%' AND (disable != 'checked' OR disable IS NULL)
  `;
  db.query(sql, (err, items) => {
    if (err) { console.error(err); return res.status(500) }

    const changingIds = items.map(i => i.changingId);
    const cases = items.map(i => `WHEN ${i.changingId} THEN ${i.id}`).join(' ');
    const sql = `
    UPDATE items SET universal_id = CASE changingId
    ${cases}
    END
    WHERE
    changingId IN (${changingIds.join(',')})`;
    db.query(sql, (err) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ items })
    })
  })
})

app.get('/update-battery-code', (req, res) => {
  const sql = `SELECT m.name, i.id, i.SKU, m.id AS mId, m.name AS model FROM items i
    LEFT JOIN model m ON m.id = i.model
    WHERE i.fullName LIKE '%Battery%'
    AND i.fullName NOT LIKE '%iPhone%'
    ORDER BY display_order
  `;
  db.query(sql, (err, items) => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ items });
  })
})

app.post('/update-battery-code2', (req, res) => {
  const { modelNums } = req.body;
  const ids = modelNums.map(i => i.id);
  const cases = modelNums.map(i => `WHEN ${i.id} THEN '${i.SKU + ' ' + i.n}'`).join(' ');

  const sql = `
    UPDATE items SET SKU = CASE id
    ${cases}
    END
    WHERE id IN (${ids})  `;
  db.query(sql, err => {
    if (err) { console.error(err); return res.status(500) }
    res.json({ success: true })
  })
})

app.get('/update-sameBuyPricesOnce', (req, res) => {
  const sql = `
    SELECT fullName, universal_id, buyPrice FROM items
    WHERE (universal_id IS NOT NULL AND (disable != 'checked' OR disable IS NULL))
    AND category != 9
    ORDER BY display_order
  `;
  db.query(sql, (err, items) => {
    if (err) { console.error(err); return res.status(500) }
    const uniqueItems = items.reduce((acc, obj) => {
      if (!acc.some(i => i.universal_id === obj.universal_id)) acc.push(obj);
      return acc;
    }, []).map((i, ind) => {
      return { buyNum: ind + 26, iniId: i.universal_id, fName: i.fullName, buyPr: i.buyPrice }
    });

    const casesForBuyPriceId = uniqueItems.map(i => `WHEN ${i.iniId} THEN ${i.buyNum}`).join(' ');
    const casesForBuyPrice = uniqueItems.map(i => `WHEN ${i.iniId} THEN ${i.buyPr}`).join(' ');
    const iniIds = uniqueItems.map(i => i.iniId);
    const sql = `
        UPDATE items
        SET
          buy_price_id = CASE universal_id
            ${casesForBuyPriceId}
          END,
          buyPrice = CASE universal_id
            ${casesForBuyPrice}
          END
        WHERE universal_id IN (${iniIds})
      `;
    db.query(sql, (err) => {
      if (err) { console.error(err); return res.status(500) }
      res.json({ uniqueItems })
    })
  })
})

app.get('/update-sameBuyPricesOnce2', (req, res) => {
  const sql = `
    SELECT
    i.id,
    CONCAT(b.name, ' ', m.name, ' ', c.name, ' ', q.name) AS name
    FROM items i
      JOIN brand b ON b.id = i.brand
      JOIN model m ON m.id = i.model
      JOIN category c ON c.id = i.category
      JOIN quality q ON q.id = i.quality
      JOIN color cl ON cl.id = i.color
    WHERE i.category = 7 AND i.brand = 1
    ORDER BY i.display_order
  `;
  db.query(sql, (err, items) => {
    if (err) { console.error(err); return res.status(500) }
    const filtIts = items.map(i => {
      return items.filter(it => it.name === i.name)
    }).reduce((acc, arr) => {
      if (!acc.some(ac => ac.some(y => y.name === arr[0].name))) acc.push(arr);
      return acc;
    }, []).map((i, ind) => {
      return { num: ind + 1596, name: i[0].name }
    })

    for (const [ind, it] of filtIts.entries()) {
      const sql = `
        UPDATE items i
          JOIN brand b ON b.id = i.brand
          JOIN model m ON m.id = i.model
          JOIN category c ON c.id = i.category
          JOIN quality q ON q.id = i.quality
        SET i.buy_price_id = ?
        WHERE CONCAT(b.name, ' ', m.name, ' ', c.name, ' ', q.name) = ?;
      `;
      db.query(sql, [it.num, it.name], (err) => {
        if (err) { console.error(err); return res.status(500) }
      })
    }
    res.json({ items })
  })
})

app.get('/fetch-expenses', async (req, res) => {
  const expenses = await fetchExpenses(req);
  res.json({ expenses });
})

async function fetchExpenses(req) {
  const { date, search } = req.query;
  let sql = `
    SELECT
      ex.id,
      ex.amount,
      IFNULL(ex.note, '') AS note,
      DATE_FORMAT(ex.time, "%Y-%m-%d, %H:%i:%s") AS time,
      w.name AS worName,
      w.id AS worId
    FROM expenses ex
    JOIN workers w on w.id = ex.workerId
    WHERE 1=1
  `;

  if (date && date.trim() !== '') {
    const parts = date.split(/\s+to\s+|,|\/|~/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      sql += ` AND DATE(time) = '${parts[0]}'`;
    } else if (parts.length >= 2) {
      sql += ` AND DATE(time) BETWEEN '${parts[0]}' AND '${parts[1]}'`;
    }
  } else {
    sql += ` AND DATE(time) BETWEEN DATE_FORMAT(CURDATE(), '%Y-%m-01') AND CURDATE()`;
  }

  if (search && search !== '') {
    sql += ` AND note LIKE '%${search}%'`;
  }

  sql += ` ORDER BY id DESC;`
  const expenses = await dbQuery(sql);

  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  const improvExps = expenses.map(e => {
    let expenseDate;
    try {
      const parts = e.time.split(',').map(s => s.trim());
      const dateParts = parts[0].split('-').map(Number);
      const timeParts = (parts[1] || '00:00:00').split(':').map(Number);
      expenseDate = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], timeParts[0] || 0, timeParts[1] || 0, timeParts[2] || 0);
    } catch {
      expenseDate = new Date(e.time.replace(',', ''));
    }

    const now = new Date();

    // Create Date objects set to midnight (00:00:00) in the local timezone for accurate day comparison
    const expMidnight = new Date(expenseDate.getFullYear(), expenseDate.getMonth(), expenseDate.getDate());
    const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let dayAgo;

    if (expMidnight.getTime() === nowMidnight.getTime()) {
      dayAgo = 'Today';
    } else if (expMidnight.getTime() < nowMidnight.getTime()) {
      // Date is in the past. Use Math.round to account for possible DST shifts.
      const daysPast = Math.round((nowMidnight.getTime() - expMidnight.getTime()) / MS_PER_DAY);
      if (daysPast === 1) {
        dayAgo = 'Yesterday';
      } else {
        dayAgo = `${daysPast}d ago`;
      }
    } else {
      // Date is in the future
      dayAgo = 'In future';
    }

    return {
      ...e,
      amount: Number(e.amount),
      dayAgo
    };
  });
  return improvExps;
}

app.get('/add-expense', async (req, res) => {
  const { wor } = req.query;
  const addedExp = await dbQuery('INSERT INTO expenses (workerId) values(?);', [wor]);

  const expenses = await fetchExpenses(req);

  await addReport('New Expense Added', '', '', wor, addedExp.insertId, null, 0, null);

  res.json({ expenses });
})

app.delete('/delete-exp/:id', async (req, res) => {
  const id = req.params.id;
  const befDelExp = await dbQuery(`SELECT amount FROM expenses WHERE id = ?`, [id]);

  await dbQuery(`DELETE FROM expenses WHERE id = ?`, [id]);

  const expenses = await fetchExpenses(req);
  const { wor } = req.query;
  await addReport('Expense Deleted', '', '', wor, id, null, befDelExp[0].amount, null);

  res.json({ expenses });
})

app.put('/update-exp/:id', async (req, res) => {
  const id = req.params.id;
  const { updVal, updFi } = req.body;
  const { oldVal, wor } = req.query;
  await dbQuery(`UPDATE expenses SET ${updFi} = ? WHERE id = ?`, [updVal, id]);

  const expenses = await fetchExpenses(req);

  if (updFi === 'amount') {
    const upRep = await dbQuery('UPDATE reports SET amount = 0 WHERE action = ? AND subId = ?', ['Expense Amount Updated', id]);
    await addReport('Expense Amount Updated', '', `${oldVal},${updVal}`, wor, id, null, updVal, null);
  }
  else if (updFi === 'note') await addReport('Expense Note Updated', '', `${oldVal},${updVal}`, wor, id, null, 0, null);


  res.json({ success: true, expenses });
})

app.put('/do-jard', async (req, res) => {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const { jardNum, id } = req.body;
    await conn.query('UPDATE items SET jard = ? WHERE id = ?', [jardNum, id]);

    const [itemrows] = await conn.query('SELECT quantity, priceOne FROM items WHERE id = ? FOR UPDATE', [id]);
    const item = itemrows[0];

    if (Number(jardNum) === item.quantity) {
      await conn.commit();
      return res.json({ success: true, updatedQnt: item.quantity });
    }

    const sellQnt = Number(String(Number(jardNum) - item.quantity).replace('-', ''));
    const sellPri = Number(item.priceOne);

    if (Number(jardNum) < item.quantity) {
      await payItemsForJard(req, conn, id, sellQnt, sellPri);
    } else if (Number(jardNum) > item.quantity) {
      await addStockItmsForJard(id, sellQnt, conn, req);
    }

    const [itRows] = await conn.query('SELECT quantity FROM items WHERE id = ? FOR UPDATE', [id]);

    await conn.commit();
    res.json({ success: true, updatedQnt: itRows[0].quantity });
  } catch (err) {
    await conn.rollback();
    console.error(err)
    res.status(500).json({ success: false, message: err.message });
  } finally {
    conn.release();
  }
})

app.put('/updateStockJardQnt', async (req, res) => {
  try {
    const { id, stock_num } = req.body;
    await dbQuery('UPDATE items SET jard_stock = ? WHERE id = ?', [stock_num, id]);

    res.json({ success: true });
  } catch (err) {
    console.log(err);
    res.json({ success: false })
  }
})

app.put('/reset-jard', async (req, res) => {
  const id = req.query.id;
  await dbQuery('UPDATE items SET jard = NULL, jard_stock = NULL WHERE id = ?', [id]);
  res.json({ success: true })
})

app.put('/res-selected-jards', async (req, res) => {
  const { brand, quality, category, resetAll } = req.body;
  const values = [];
  let sql = `
  UPDATE items i
    LEFT JOIN brand b ON i.brand = b.id
    LEFT JOIN category c ON i.category = c.id
    LEFT JOIN quality q ON i.quality = q.id
  SET i.jard = NULL, jard_stock = NULL
  WHERE 1=1
  `;

  if (resetAll) {
    sql += ' AND i.id > ?';
    values.push(-1)
    await dbQuery(sql, values);
    return res.json({ success: true });
  }

  if (brand !== 'Brand') {
    sql += ` AND b.name = ?`;
    values.push(brand)
  }

  if (quality !== 'Quality') {
    sql += ` AND q.name = ?`;
    values.push(quality)
  }

  if (category !== 'Category') {
    sql += ` AND c.name = ?`;
    values.push(category)
  }

  await dbQuery(sql, values);
  res.json({ success: true })
})

app.post('/fetch-reports', async (req, res) => {
  const reports = await getReportsFromDatabase(req);

  const submCancTots = await getPaidAndCanceledInvBuyAmount(reports);
  const { submInvTot, cancInvTot } = submCancTots;

  const fetchedBuyPrs = await fetchAllItemBuyPrices();

  const drwAm = Number((await dbQuery('SELECT drawer FROM app_settings WHERE id = 1'))[0].drawer);
  const { totBuyPr, totRealBuyPr } = fetchedBuyPrs;

  const loans = await dbQuery('SELECT amount FROM loans WHERE amount != 0');
  let loanTot = 0;
  loans.forEach(l => loanTot += Number(l.amount));
  loanTot = Math.round(loanTot);

  const pendingStockAmounts = await dbQuery('SELECT pending_amount FROM stockentinvs WHERE pending_amount != 0 AND invStatus = "Pending"');
  let pendStockTot = 0;
  pendingStockAmounts.forEach(p => pendStockTot += Number(p.pending_amount));
  pendStockTot = Math.round(pendStockTot);

  const { needProf } = req.body;
  let profit = 0;
  needProf ? profit = await handleReportProfit(req) : '';
  res.json({ reports, submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit });
})

async function getReportsFromDatabase(req) {
  const { date } = req.query;
  const { actionFilt } = req.body;
  let sql = `
    SELECT
      r.id,
      r.action,
      r.note,
      r.extra,
      r.subId,
      r.customerId,
      r.amount,
      DATE_FORMAT(r.date, "%Y-%m-%d, %H:%i:%s") AS date,
      w.name AS worName,
      cu.name AS cusName,
      d.name AS delName,
      w.id AS worId,
      d.id AS delId,
      p.invStatus,
      p.rel_inv_num,
      s.sku AS stSKU,
      l.is_my_loan,
      DATE_FORMAT(p.newDate, "%Y-%m-%d, %H:%i:%s") AS invDate,
      DATE_FORMAT(l.nowDate, "%Y-%m-%d, %H:%i:%s") AS loanDate,
      DATE_FORMAT(s.nowDate, "%Y-%m-%d, %H:%i:%s") AS stoDate,
      DATE_FORMAT(e.time, "%Y-%m-%d, %H:%i:%s") AS expDate
    FROM reports r
    LEFT JOIN workers w ON w.id = r.workerId
    LEFT JOIN customers cu ON cu.id = r.customerId
    LEFT JOIN deliveries d ON d.id = r.delId
    LEFT JOIN posinvoices p ON p.id = r.subId
    LEFT JOIN loans l ON l.id = r.subId
    LEFT JOIN stockentinvs s ON s.id = r.subId
    LEFT JOIN expenses e ON e.id = r.subId
    WHERE 1=1
  `;
  if (date && date.trim() !== '') {
    const parts = date.split(/\s+to\s+|,|\/|~/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      sql += ` AND DATE(r.date) = '${parts[0]}'`;
    } else if (parts.length >= 2) {
      sql += ` AND DATE(r.date) BETWEEN '${parts[0]}' AND '${parts[1]}'`;
    }
  } else {
    sql += ` AND DATE(r.date) = CURDATE()`;
  }

  const values = [];
  if (actionFilt) {
    sql += ` AND r.action = ?`;
    values.push(actionFilt);
  }

  const reports = await dbQuery(sql, values);
  return reports;
}

async function handleReportProfit(req) {
  let sql = `
    SELECT
      t.quantity, s.buyPrice, pt.sellPrice, p.discount, p.id AS posId
    FROM posinvoices p
      JOIN targstockinvs t ON t.pos_id = p.id
      JOIN stockitems s ON s.inv_id = t.stockInv_id AND s.itemId = t.itemId
      JOIN positems pt ON pt.pos_id = p.id AND pt.itemId = t.itemId
    where 1=1 AND
    p.invStatus = 'Paid' AND
    p.customerId != 5299
  `;
  const { date } = req.query;
  if (date && date.trim() !== '') {
    const parts = date.split(/\s+to\s+|,|\/|~/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      sql += ` AND DATE(p.newDate) = '${parts[0]}'`;
    } else if (parts.length >= 2) {
      sql += ` AND DATE(p.newDate) BETWEEN '${parts[0]}' AND '${parts[1]}'`;
    }
  } else {
    sql += ` AND DATE(p.newDate) = CURDATE()`;
  }

  const posInvs = await dbQuery(sql);
  let buyTot = 0;
  let sellTot = 0;
  let discontTot = 0;
  const posIds = [];
  posInvs.forEach(i => {
    buyTot += i.quantity * Number(i.buyPrice);
    sellTot += i.quantity * Number(i.sellPrice);
    if (!posIds.includes(i.posId)) discontTot += Number(i.discount);
    posIds.push(i.posId);
  });

  const profit = Math.round((sellTot - buyTot) - discontTot);
  return profit;
}

async function fetchAllItemBuyPrices() {
  const allStockItms = await dbQuery(`
    SELECT s.lastQuantity, s.buyPrice, i.buyPrice AS itCurrPrice FROM stockitems s
      JOIN items i ON i.id = s.itemId
      JOIN stockentinvs st ON st.id = s.inv_id
    WHERE s.lastQuantity != 0 AND st.invStatus != 'Pending'
  `);
  let totBuyPr = 0;
  let totRealBuyPr = 0;
  allStockItms.forEach(i => {
    totBuyPr += i.lastQuantity * Number(i.itCurrPrice);
    totRealBuyPr += i.lastQuantity * Number(i.buyPrice);
  })
  return { totBuyPr, totRealBuyPr };
}

async function getPaidAndCanceledInvBuyAmount(reports) {
  const paidInvIds = reports.filter(r => {
    return (r.action === 'Invoice Paid' || r.action === 'Invoice Submitted') &&
      r.customerId === 5299 && r.invStatus === 'Paid';
  }).map(i => i.subId);

  const canceledInvIds = reports.filter(r => {
    const isRepDateEqual = r.date.split(',')[0] === r.invDate?.split(',')[0];
    const oldNotCounted = r.note === "NotCounted";
    return r.action === 'Invoice Canceled' && r.customerId === 5299 &&
      r.invStatus && !isRepDateEqual && !oldNotCounted;
  }).map(i => i.subId);

  let bothPaidAndCancIds = [];
  paidInvIds.forEach(i => bothPaidAndCancIds.push(i));
  canceledInvIds.forEach(i => bothPaidAndCancIds.push(i));

  if (bothPaidAndCancIds.length === 0) bothPaidAndCancIds = -1;
  const tarStBuyPrsForStock = await dbQuery(`
    SELECT
      t.quantity,
      s.buyPrice,
      p.invStatus,
      p.customerId,
      p.id
    FROM targstockinvs t
    LEFT join stockitems s on s.inv_id = t.stockInv_id AND s.itemId = t.itemId
    LEFT join posinvoices p on p.id = t.pos_id
    WHERE t.pos_id IN (${bothPaidAndCancIds})`
  );
  let submInvTot = 0;
  let cancInvTot = 0;
  tarStBuyPrsForStock.filter(i => i.invStatus === 'Paid').forEach(i => submInvTot += i.quantity * Number(i.buyPrice));
  tarStBuyPrsForStock.filter(i => i.invStatus !== 'Paid').forEach(i => cancInvTot += i.quantity * Number(i.buyPrice));
  return { submInvTot, cancInvTot };
}

async function addReport(action, note, extra, wor, subId, customerId, amount, delId) {
  const reportSql = `
    INSERT INTO reports (action, note, extra, workerId, subId, customerId, amount, delId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const result = await dbQuery(reportSql, [action, note, extra, wor, subId, customerId, amount, delId]);
  notifyReportChange('report_added', { id: result.insertId });
  return result;
}

app.put('/update-kept-money', async (req, res) => {
  const { drw } = req.query;

  await dbQuery('UPDATE app_settings SET drawer = ? WHERE id = ?', [drw === '' ? 0 : drw, 1]);
  res.json({ success: true });
})

const WebSocket = require('ws');
const { assert } = require("console");

// Create WebSocket server on the same port as your HTTP server
const server = require('http').createServer(app);
const wss = new WebSocket.Server({ server });

// Store connected clients
const clients = new Set();

wss.on('connection', (ws) => {
  // console.log('Client connected to WebSocket');
  clients.add(ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      if (data.type === 'subscribe') {
        ws.channel = data.channel; // e.g., 'reports'
        // console.log(`Client subscribed to ${data.channel}`);
      }
    } catch (error) {
      console.error('WebSocket message error:', error);
    }
  });

  ws.on('close', () => {
    // console.log('Client disconnected');
    clients.delete(ws);
  });

  ws.on('error', (error) => {
    console.error('WebSocket client error:', error);
    clients.delete(ws);
  });
});

function notifyReportChange(changeType, data = {}) {
  const message = JSON.stringify({
    type: 'report_updated',
    changeType,
    data,
    timestamp: new Date().toISOString()
  });

  // console.log(`Broadcasting to ${clients.size} clients:`, message); // Add this for debugging

  clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN && client.channel === 'reports') {
      try {
        client.send(message);
      } catch (error) {
        console.error('Error sending to client:', error);
        clients.delete(client);
      }
    }
  });
}

app.get('/get-cat-img_url/:id', async (req, res) => {
  const { id } = req.params;
  const tarCat = (await dbQuery('SELECT img_url FROM category WHERE id = ?', [id]))[0];
  res.json({ tarCat })
})

app.get('/upd-cat-img_url/:id', async (req, res) => {
  const id = req.params.id;
  const newUrl = req.query.newUrl;
  await dbQuery('UPDATE category SET img_url = ? WHERE id = ?', [newUrl, id]);

  res.json({ success: true })
})

app.get('/get-cust-orders-one-month', async (req, res) => {
  const orders = await dbQuery(`
    SELECT
      o.id,
      DATE_FORMAT(o.time, "%Y-%m-%d, %H:%i:%s") AS time,
      o.items,
      o.cust_id,
      o.is_checked,
      c.name AS cust_name
    FROM cust_inv_orders o
    JOIN customers c ON c.id = o.cust_id
    WHERE o.time >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
    ORDER BY o.id DESC
  `);
  res.json({ orders });
})

app.get('/get-order-check-too/:id', async (req, res) => {
  const { id } = req.params;
  const { justShow } = req.query;
  const order = (await dbQuery(
    `SELECT
      co.items, c.priceLevel
    FROM cust_inv_orders co
    JOIN customers c ON c.id = co.cust_id
    WHERE co.id = ?
    `, [id]
  ))[0];
  const itIds = order.items.map(i => i.id);
  const items = await dbQuery(`
    SELECT
      i.id,
      i.disable,
      i.noExcel,
      i.universal_id,
      i.boxId,
      i.sku,
      CONCAT_WS(' ',b.name, m.name, NULLIF(cl.name, ''), c.name, q.name) AS itemName,
      i.priceOne0,
      i.priceTwo,
      i.priceThree,
      i.priceOne,
      i.priceFive,
      i.priceSix,
      i.priceSevin,
      i.buyPrice,
      i.quantity AS currQnt
    FROM items i
      JOIN brand b ON b.id = i.brand
      JOIN model m ON m.id = i.model
      JOIN color cl ON cl.id = i.color
      JOIN category c ON c.id = i.category
      JOIN quality q ON q.id = i.quality
    WHERE i.id IN (${itIds})
  `);
  for (const item of order.items) {
    const tarI = items.find(i => i.id === item.id);
    item.fName = tarI.itemName;
    item.priceOne0 = tarI.priceOne0;
    item.priceTwo = tarI.priceTwo;
    item.priceThree = tarI.priceThree;
    item.priceOne = tarI.priceOne;
    item.priceFive = tarI.priceFive;
    item.priceSix = tarI.priceSix;
    item.priceSevin = tarI.priceSevin;
    item.buyPrice = tarI.buyPrice;
    item.boxId = tarI.boxId;
    item.sku = tarI.sku;
    item.currQnt = tarI.currQnt;
    item.disable = tarI.disable;
    item.noExcel = tarI.noExcel;
    item.universal_id = tarI.universal_id;
    if (item.disable === 'checked' && item.universal_id) {
      const beforeChangedName = item.fName;
      const orgIt = await getOrigItem(item.universal_id);
      if (!orgIt) continue;

      item.id = orgIt.id;
      item.fName = orgIt.itemName;
      item.currQnt = orgIt.quantity;
      item.orderedItem = beforeChangedName;
    }
  }

  if (!justShow) await dbQuery('UPDATE cust_inv_orders SET is_checked = ? WHERE id = ?', [1, id]);
  res.json({ order });
})

async function getOrigItem(uniId) {
  const itemSql = `
    SELECT
      i.id,
      CONCAT_WS(' ',b.name, m.name, NULLIF(cl.name, ''), c.name, q.name) AS itemName,
      i.quantity,
      i.buyPrice,
      i.priceOne
    FROM items i
      JOIN brand b ON i.brand = b.id
      JOIN model m ON i.model = m.id
      JOIN color cl ON i.color = cl.id
      JOIN category c ON i.category = c.id
      JOIN quality q ON i.quality = q.id
    WHERE i.universal_id = ? AND (i.disable IS NULL OR i.disable != 'checked')
  `;
  const item = (await dbQuery(itemSql, [uniId]))[0];
  return item;
}

app.get('/get-orig-item/:uniId', async (req, res) => {
  const { uniId } = req.params;
  const itemSql = `
    SELECT
      i.id,
      CONCAT_WS(' ',b.name, m.name, NULLIF(cl.name, ''), c.name, q.name) AS itemName,
      i.quantity,
      i.buyPrice,
      i.priceOne
    FROM items i
      JOIN brand b ON i.brand = b.id
      JOIN model m ON i.model = m.id
      JOIN color cl ON i.color = cl.id
      JOIN category c ON i.category = c.id
      JOIN quality q ON i.quality = q.id
    WHERE i.universal_id = ? AND (i.disable IS NULL OR i.disable != 'checked')
  `;
  const item = (await dbQuery(itemSql, [uniId]))[0];
  res.json({ item });
})

app.get('/check-password', (req, res) => {
  const { password } = req.query;

  res.json({ isPass: password === '62610767' ? true : false })
})

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});