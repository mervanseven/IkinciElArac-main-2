const express = require('express');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const axios = require('axios');
const path = require('path');
const cors = require('cors');
const soap = require('soap');
const fs = require('fs');
const db = require('./database'); // MySQL bağlantısı

// ===== BUSINESS PROCESS LAYER =====
const PricePredictionWorkflow = require('./BusinessProcessLayer/workflows/PricePredictionWorkflow');
const VehicleInfoWorkflow = require('./BusinessProcessLayer/workflows/VehicleInfoWorkflow');
const ValidationService = require('./BusinessProcessLayer/services/ValidationService');

const app = express();
app.use(express.json());
app.use(cors());

const protoPath = path.join(__dirname, '..', 'gRPC', 'predict.proto');
const packageDefinition = protoLoader.loadSync(protoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
});
const predictProto = grpc.loadPackageDefinition(packageDefinition).PricePrediction;
const client = new predictProto('localhost:50051', grpc.credentials.createInsecure());

// ===== BPL Workflow Instances =====
const pricePredictionWorkflow = new PricePredictionWorkflow(client);
const vehicleInfoWorkflow = new VehicleInfoWorkflow();
const validationService = new ValidationService();

// --- SOAP Service Implementation ---
const vehicleService = {
    VehicleService: {
        VehicleServicePort: {
            // SOAP Method 1: Get Vehicle Information (BPL kullanarak)
            GetVehicleInfo: async function(args, callback) {
                try {
                    const aracId = args.arac_id;
                    
                    // BPL Workflow kullan (mantık aynı, sadece taşındı)
                    const result = await vehicleInfoWorkflow.execute(aracId);
                    callback(null, result);
                } catch (error) {
                    console.error('GetVehicleInfo Error:', error);
                    callback({
                        success: false,
                        arac_id: args.arac_id,
                        marka: "",
                        model: "",
                        yil: 0,
                        fiyat: 0,
                        mesaj: error.message
                    });
                }
            },

            // SOAP Method 2: Calculate Price (BPL kullanarak)
            CalculatePrice: async function(args, callback) {
                try {
                    // BPL Workflow kullan (mantık aynı, sadece taşındı)
                    const result = await pricePredictionWorkflow.execute(args, 1, 0);
                    callback(null, result);
                } catch (error) {
                    console.error('CalculatePrice Error:', error);
                    callback({
                        success: false,
                        tahmin_tl: "0",
                        tahmin_eur: "0",
                        tahmin_usd: "0",
                        mesaj: error.message
                    });
                }
            }
        }
    }
};

// Load WSDL and create SOAP server
const wsdlPath = path.join(__dirname, 'vehicleService.wsdl');
const wsdlXml = fs.readFileSync(wsdlPath, 'utf8');


// --- REST API ENDPOINT (BPL kullanarak) ---
app.post('/api/predict', async (req, res) => {
    try {
        const kullaniciId = req.body.kullanici_id || 1;
        const aracId = req.body.arac_id || 0;
        
        // BPL Workflow kullan (mantık aynı, sadece taşındı)
        const result = await pricePredictionWorkflow.execute(req.body, kullaniciId, aracId);
        
        res.json({
            success: result.success,
            tahmin_tl: result.tahmin_tl,
            tahmin_eur: result.tahmin_eur,
            tahmin_usd: result.tahmin_usd,
            kur_bilgisi: "Anlık veriler Hazır API üzerinden çekildi (REST → BPL → gRPC → ML → DB)"
        });
    } catch (error) {
        console.error("Predict Error:", error);
        res.status(500).json({ 
            success: false,
            error: error.message 
        });
    }
});

// --- GET ENDPOINT: Araç listesi (BPL kullanarak) ---
app.get('/api/vehicles', async (req, res) => {
    try {
        // BPL Workflow kullan (mantık aynı, sadece taşındı)
        const result = await vehicleInfoWorkflow.getVehicleList(100);
        res.json(result);
    } catch (error) {
        console.error('Vehicles Error:', error);
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});


// --- SOAP Endpoint ---
app.listen(3000, () => {
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("✅ SOA Gateway (Node.js) 3000 portunda hazır");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("📊 REST API:");
    console.log("   POST http://localhost:3000/api/predict");
    console.log("   GET  http://localhost:3000/api/vehicles");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    
    // Create SOAP service endpoint
    soap.listen(app, '/soap/vehicle', vehicleService, wsdlXml, function() {
        console.log("📡 SOAP Servisi:");
        console.log("   http://localhost:3000/soap/vehicle");
        console.log("   WSDL: http://localhost:3000/soap/vehicle?wsdl");
        console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
        console.log("🏗️  6 Katmanlı SOA Mimarisi Aktif:");
        console.log("   ✅ 1. Presentation Layer (ASP.NET MVC)");
        console.log("   ✅ 2. Business Process Layer (Workflows)");
        console.log("   ✅ 3. Service Layer (SOAP + REST)");
        console.log("   ✅ 4. Service Component (gRPC)");
        console.log("   ✅ 5. Data Access Layer (MySQL)");
        console.log("   ✅ 6. Integration Layer (ExchangeRate API)");
        console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    });
});