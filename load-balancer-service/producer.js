const express = require('express');
const amqp = require('amqplib');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

const PORT_PRODUCER = 8080;
const QUEUE_NAME = 'antrean_prediksi_panen';

let channel;
let replyQueue;
const pendingRequests = new Map();

// Inisialisasi koneksi RabbitMQ saat Producer menyala
async function initRabbitMQ() {
    try {
        const connection = await amqp.connect('amqps://rzirfcxo:U-CtVUzRYuk83xD1LEw8cfPYC98X_EvQ@gnu.lmq.cloudamqp.com/rzirfcxo');
        channel = await connection.createChannel();

        await channel.assertQueue(QUEUE_NAME, { durable: true });

        // Buat antrean sementara khusus untuk menerima balasan dari Consumer
        const q = await channel.assertQueue('', { exclusive: true });
        replyQueue = q.queue;

        channel.consume(replyQueue, (msg) => {
            const corrId = msg.properties.correlationId;
            if (pendingRequests.has(corrId)) {
                const resolve = pendingRequests.get(corrId);
                pendingRequests.delete(corrId);
                resolve(JSON.parse(msg.content.toString()));
            }
        }, { noAck: true });

        console.log(`🐇 [Producer] Terhubung ke RabbitMQ Broker (Queue: ${QUEUE_NAME})`);
    } catch (err) {
        console.error('❌ [Producer] Gagal koneksi ke RabbitMQ:', err.message);
    }
}

// Endpoint status untuk Dasbor React (menampilkan jumlah Consumer aktif di RabbitMQ)
app.get('/status-cluster', async (req, res) => {
    try {
        const queueInfo = await channel.checkQueue(QUEUE_NAME);
        const jumlahAktif = queueInfo.consumerCount;

        const cluster = [1, 2, 3].map((num) => ({
            id: `RabbitMQ Worker #${num}`,
            port: 5672,
            status: num <= jumlahAktif ? 'ONLINE' : 'OFFLINE'
        }));

        res.json({ cluster, consumer_aktif: jumlahAktif });
    } catch {
        res.json({ cluster: [] });
    }
});

// Endpoint utama yang dipanggil React
app.post('/distribusi-prediksi', async (req, res) => {
    if (!channel) {
        return res.status(500).json({ status: 'gagal', pesan: 'RabbitMQ belum terhubung.' });
    }

    const correlationId = crypto.randomUUID();

    // Tunggu balasan dari salah satu Consumer
    const responsePromise = new Promise((resolve, reject) => {
        pendingRequests.set(correlationId, resolve);

        // Timeout 5 detik jika semua Consumer mati
        setTimeout(() => {
            if (pendingRequests.has(correlationId)) {
                pendingRequests.delete(correlationId);
                reject(new Error('Timeout: Tidak ada Consumer RabbitMQ yang aktif merespons.'));
            }
        }, 5000);
    });

    console.log(`📨 [Producer] Mengirim tugas ke RabbitMQ (ID: ${correlationId.slice(0, 8)})...`);

    // Kirim pesan ke antrean RabbitMQ
    channel.sendToQueue(
        QUEUE_NAME,
        Buffer.from(JSON.stringify(req.body)),
        {
            correlationId,
            replyTo: replyQueue,
            persistent: true
        }
    );

    try {
        const hasil = await responsePromise;
        res.json(hasil);
    } catch (err) {
        res.status(503).json({ status: 'gagal', pesan: err.message });
    }
});

app.listen(PORT_PRODUCER, async () => {
    console.log(`🚀 [Producer Gateway] Aktif di http://127.0.0.1:${PORT_PRODUCER}`);
    await initRabbitMQ();
});