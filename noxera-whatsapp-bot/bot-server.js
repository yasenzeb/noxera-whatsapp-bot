/**
 * NOXERA — WhatsApp Bot Server
 * يشتغل على Koyeb — 24/7
 *
 * المهمة: يستقبل الطلبات من Vercel API ويبعتها عبر واتساب تلقائياً
 *
 * Setup:
 *   npm install
 *   node server.js
 *   → امسح الـ QR Code بواتساب مرة واحدة بس
 *   → بعدها السيرفر يتذكر الجلسة ويشتغل تلقائياً
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const express               = require('express');
const cors                  = require('cors');
require('dotenv').config();

const app  = express();
const PORT = process.env.PORT || 4000;

// ── رقم الواتساب اللي هتتبعتله الطلبات ──────────────────────
const OWNER_NUMBER = process.env.OWNER_NUMBER || '201026490075';

// ── Secret key — نفس الـ key في Vercel env ───────────────────
const BOT_SECRET = process.env.BOT_SECRET || 'noxera_bot_secret_2026';

// ── Middleware ────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ── WhatsApp Client ───────────────────────────────────────────
let isReady    = false;
let qrCodeData = '';

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './wa_session' }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
      '--disable-gpu',
    ],
  },
});

// ── Events ────────────────────────────────────────────────────
client.on('qr', (qr) => {
  qrCodeData = qr;
  isReady    = false;
  console.log('\n══════════════════════════════════════');
  console.log('  QR CODE جاهز — افتح /qr في المتصفح');
  console.log('══════════════════════════════════════\n');
});

client.on('ready', () => {
  isReady    = true;
  qrCodeData = '';
  console.log('✅ واتساب متصل وجاهز لاستقبال الطلبات');
});

client.on('authenticated', () => {
  console.log('🔐 تم المصادقة بنجاح');
});

client.on('auth_failure', (msg) => {
  isReady = false;
  console.error('❌ فشل المصادقة:', msg);
});

client.on('disconnected', (reason) => {
  isReady = false;
  console.warn('⚠️ انقطع الاتصال:', reason);
  // إعادة الاتصال تلقائياً بعد 10 ثواني
  setTimeout(() => client.initialize(), 10000);
});

// ── Start WhatsApp client ─────────────────────────────────────
client.initialize();

/* ════════════════════════════════════════════════════════════
   API ENDPOINTS
════════════════════════════════════════════════════════════ */

/**
 * GET /health
 * Vercel وKoyeb بيستخدموه للتأكد إن السيرفر شغال
 */
app.get('/health', (req, res) => {
  res.json({
    status:  'ok',
    wa_ready: isReady,
    uptime:  Math.floor(process.uptime()) + 's',
  });
});

/**
 * GET /qr
 * اعرض QR Code في المتصفح عشان تمسحه بواتساب
 */
app.get('/qr', (req, res) => {
  if (isReady) {
    return res.send(`
      <html dir="rtl">
        <body style="background:#1B191A;color:#E9E4E0;font-family:Cairo,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;flex-direction:column;gap:1rem">
          <h2 style="color:#943A1F;font-size:2rem">✅ واتساب متصل بالفعل!</h2>
          <p style="opacity:0.6">البوت شغال وجاهز لاستقبال الطلبات</p>
        </body>
      </html>
    `);
  }

  if (!qrCodeData) {
    return res.send(`
      <html dir="rtl">
        <body style="background:#1B191A;color:#E9E4E0;font-family:Cairo,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;flex-direction:column;gap:1rem">
          <h2>⏳ جاري تحميل الـ QR...</h2>
          <p style="opacity:0.6">انتظر ثوان وحدّث الصفحة</p>
          <script>setTimeout(()=>location.reload(), 3000)</script>
        </body>
      </html>
    `);
  }

  // عرض QR كصورة باستخدام qrcode library
  res.send(`
    <html dir="rtl">
      <head>
        <title>NOXERA Bot — QR Code</title>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      </head>
      <body style="background:#1B191A;color:#E9E4E0;font-family:Cairo,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;flex-direction:column;gap:1.5rem;padding:2rem">
        <h1 style="font-family:monospace;letter-spacing:4px;color:#943A1F">NOXERA BOT</h1>
        <p style="opacity:0.7;font-size:1.1rem">امسح الـ QR Code بواتساب لربط البوت</p>
        <div id="qrcode" style="background:white;padding:16px;border-radius:8px"></div>
        <p style="opacity:0.4;font-size:0.8rem">الصفحة هتتحدّث تلقائياً كل 30 ثانية</p>
        <script>
          new QRCode(document.getElementById('qrcode'), {
            text: '${qrCodeData.replace(/'/g, "\\'")}',
            width: 256, height: 256,
            colorDark: '#000000', colorLight: '#ffffff',
          });
          setTimeout(() => location.reload(), 30000);
        </script>
      </body>
    </html>
  `);
});

/**
 * POST /send-order
 * Vercel بيبعت الطلب هنا، والبوت يبعته واتساب
 *
 * Body: {
 *   secret: string,
 *   order: {
 *     product, price, shipping, total,
 *     name, phone, gov, address, payMethod
 *   }
 * }
 */
app.post('/send-order', async (req, res) => {
  // ── تحقق من الـ secret ──────────────────────────────────────
  if (req.body.secret !== BOT_SECRET) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  if (!isReady) {
    return res.status(503).json({
      success: false,
      error:   'WhatsApp not connected yet. Visit /qr to scan.',
    });
  }

  const o = req.body.order;
  if (!o) {
    return res.status(400).json({ success: false, error: 'No order data' });
  }

  // ── بناء الرسالة ────────────────────────────────────────────
  const message =
    `🖤 *طلب جديد من NOXERA* 🖤\n\n` +
    `👕 *المنتج:* ${o.product}\n` +
    `💵 *السعر:* ${o.price} ج.م\n` +
    `🚚 *الشحن:* ${o.shipping} ج.م\n` +
    `💰 *الإجمالي:* ${o.total} ج.م\n\n` +
    `👤 *الاسم:* ${o.name}\n` +
    `📞 *الموبايل:* ${o.phone}\n` +
    `📍 *المحافظة:* ${o.gov}\n` +
    `🏡 *العنوان:* ${o.address}\n` +
    `💳 *الدفع:* ${o.payMethod}\n\n` +
    `🕐 *الوقت:* ${new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}`;

  try {
    // رقم المالك بصيغة واتساب
    const chatId = OWNER_NUMBER.replace(/\D/g, '') + '@c.us';
    await client.sendMessage(chatId, message);
    console.log(`✅ تم إرسال طلب: ${o.product} — ${o.name}`);
    res.json({ success: true });
  } catch (err) {
    console.error('❌ فشل إرسال الرسالة:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Start Express ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🤖 NOXERA WhatsApp Bot`);
  console.log(`🌐 Server: http://localhost:${PORT}`);
  console.log(`📱 QR Page: http://localhost:${PORT}/qr`);
  console.log(`❤️  Health: http://localhost:${PORT}/health\n`);
});
