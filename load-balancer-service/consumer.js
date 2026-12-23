const amqp = require('amqplib');
const axios = require('axios');

const workerId = process.argv[2] || '1';
const QUEUE_NAME = 'antrean_prediksi_panen';

async function startConsumer() {
    try {
        // 1. Koneksi ke RabbitMQ lokal
        const connection = await amqp.connect('amqps://rzirfcxo:U-CtVUzRYuk83xD1LEw8cfPYC98X_EvQ@gnu.lmq.cloudamqp.com/rzirfcxo');
        const channel = await connection.createChannel();
        // 2. Pastikan antrean (queue) tersedia
        await channel.assertQueue(QUEUE_NAME, { durable: true });

        // 3. Fair Dispatch: Jangan kasih tugas baru sebelum tugas saat ini selesai
        channel.prefetch(1);

        console.log(`✅ [Consumer Worker #${workerId}] Terhubung ke RabbitMQ. Menunggu tugas di '${QUEUE_NAME}'...`);

        // 4. Dengarkan pesan masuk
        channel.consume(QUEUE_NAME, async (msg) => {
            if (!msg) return;

            const payload = JSON.parse(msg.content.toString());
            console.log(`⚙️ [Worker #${workerId}] Mengambil tugas dari RabbitMQ (Lahan: ${payload.farm_size_hectares} Ha)...`);

            let hasilResponse;
            try {
                // Teruskan ke mesin AI FastAPI (Port 8000)
                const responseAI = await axios.post('http://127.0.0.1:8000/prediksi', payload);
                hasilResponse = {
                    ...responseAI.data,
                    worker_node: `RabbitMQ Worker #${workerId}`,
                    failover_terjadi: false,
                    catatan_failover: []
                };
            } catch (error) {
                hasilResponse = {
                    status: 'gagal',
                    pesan: `Worker #${workerId} gagal menghubungi FastAPI di Port 8000.`
                };
            }

            // 5. Kirim balik hasilnya ke antrean balasan (replyTo) milik Producer
            channel.sendToQueue(
                msg.properties.replyTo,
                Buffer.from(JSON.stringify(hasilResponse)),
                { correlationId: msg.properties.correlationId }
            );

            // 6. Konfirmasi ke RabbitMQ bahwa tugas sudah selesai (Manual ACK)
            channel.ack(msg);
            console.log(`📤 [Worker #${workerId}] Hasil dikirim balik & di-ACK.`);
        });
    } catch (err) {
        console.error(`❌ [Worker #${workerId}] Gagal terhubung ke RabbitMQ:`, err.message);
    }
}

startConsumer();