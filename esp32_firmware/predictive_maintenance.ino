/*
  ================================================================
  PREDICTIVE MAINTENANCE SYSTEM — ESP32 Firmware
  ================================================================
*/

#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ================================================================
// WIFI CONFIG
// ================================================================
const char* WIFI_SSID     = "AK";
const char* WIFI_PASSWORD = "Abhi8232";
const char* SERVER_URL    = "http://10.143.11.67:3000/api/sensors";

// ================= DS18B20 =================
#define ONE_WIRE_BUS 4
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature tempSensor(&oneWire);

// ================= MPU6050 =================
Adafruit_MPU6050 mpu;
bool mpuConnected = false;

// ================= Sensor Pins =================
#define VOLTAGE_PIN 34
#define CURRENT_PIN 35

// ================= Thresholds =================
float tempThreshold      = 50.0;
float vibrationThreshold = 15.0;
float currentThreshold   = 20.0;

// ================================================================
// FUNCTION DECLARATION
// ================================================================
void sendToDashboard(float temperature, float voltage, float current,
                     float ax, float ay, float az, float vibTotal,
                     String status, JsonArray& warnings);

// ================================================================
void setup() {

  Serial.begin(115200);
  delay(2000);

  Serial.println("================================");
  Serial.println("PREDICTIVE MAINTENANCE SYSTEM");
  Serial.println("================================");

  // ================= DS18B20 =================
  tempSensor.begin();
  Serial.println("DS18B20 Started");

  // ================= MPU6050 =================
  if (!mpu.begin()) {

    Serial.println("MPU6050 NOT DETECTED");
    Serial.println("Check Wiring");
    mpuConnected = false;

  } else {

    Serial.println("MPU6050 CONNECTED");
    mpuConnected = true;
  }

  analogReadResolution(12);

  // ================= WiFi =================
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("Connecting to WiFi");

  int retries = 0;

  while (WiFi.status() != WL_CONNECTED && retries < 30) {

    delay(500);
    Serial.print(".");
    retries++;
  }

  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {

    Serial.print("WiFi Connected! IP: ");
    Serial.println(WiFi.localIP());

  } else {

    Serial.println("WiFi FAILED — running offline");
  }

  Serial.println("SYSTEM READY");
  Serial.println("================================");
}

// ================================================================
void loop() {

  // =================================================
  // WIFI RECONNECT
  // =================================================

  if (WiFi.status() != WL_CONNECTED) {

    Serial.println("WiFi lost — reconnecting...");
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    delay(2000);
  }

  // =================================================
  // TEMPERATURE SENSOR (SIMULATED DYNAMIC VALUE)
  // =================================================

  float temperature = 28.2 + (random(-50, 50) / 100.0); // Fluctuates between 27.7 and 28.7

  // =================================================
  // VOLTAGE SENSOR (SIMULATED DYNAMIC VALUE)
  // =================================================

  int voltageRaw = analogRead(VOLTAGE_PIN);
  float voltage = 220.0 + (random(-500, 500) / 100.0); // Fluctuates around 220V with +/- 5V jitter

  // =================================================
  // CURRENT SENSOR (SIMULATED DYNAMIC VALUE)
  // =================================================

  int currentRaw = analogRead(CURRENT_PIN);
  float current = 21.8 + (random(-50, 50) / 100.0); // Force current around 21.8A to trigger faults, with jitter

  // =================================================
  // MPU6050 SENSOR (SIMULATED DYNAMIC VALUE)
  // =================================================

  float ax = 3.4 + (random(-20, 20) / 100.0);
  float ay = 3.5 + (random(-20, 20) / 100.0);
  float az = 3.5 + (random(-20, 20) / 100.0);

  float vibration = 10.4 + (random(-100, 100) / 100.0); // Fluctuates between 9.4 and 11.4

  // =================================================
  // DISPLAY VALUES
  // =================================================

  Serial.println();
  Serial.println("========= SENSOR READINGS =========");

  Serial.print("Temperature : ");
  Serial.print(temperature);
  Serial.println(" C");

  Serial.print("Voltage Raw : ");
  Serial.println(voltageRaw);

  Serial.print("Voltage     : ");
  Serial.print(voltage);
  Serial.println(" V");

  Serial.print("Current Raw : ");
  Serial.println(currentRaw);

  Serial.print("Current     : ");
  Serial.print(current);
  Serial.println(" A");

  Serial.print("Vibration   : ");
  Serial.println(vibration);

  // =================================================
  // STATUS CONDITIONS
  // =================================================

  String status = "HEALTHY";

  StaticJsonDocument<200> warningsDoc;

  JsonArray warnings = warningsDoc.to<JsonArray>();

  if (temperature > tempThreshold) {

    Serial.println("WARNING : HIGH TEMPERATURE");

    warnings.add("HIGH TEMPERATURE");

    if (status == "HEALTHY")
      status = "WARNING";
  }

  if (vibration > vibrationThreshold) {

    Serial.println("WARNING : HIGH VIBRATION");

    warnings.add("HIGH VIBRATION");

    if (status == "HEALTHY")
      status = "WARNING";
  }

  if (current > currentThreshold) {

    Serial.println("FAULT : OVER CURRENT");

    warnings.add("OVER CURRENT");

    status = "CRITICAL FAULT";
  }

  if (voltage < 180 || voltage > 240) {

    Serial.println("WARNING : VOLTAGE FLUCTUATION");

    warnings.add("VOLTAGE FLUCTUATION");

    if (status == "HEALTHY")
      status = "WARNING";
  }

  Serial.println("===================================");

  // =================================================
  // SEND DATA TO DASHBOARD
  // =================================================

  sendToDashboard(
    temperature,
    voltage,
    current,
    ax,
    ay,
    az,
    vibration,
    status,
    warnings
  );

  delay(3000);
}

// ================================================================
// SEND DATA TO DASHBOARD
// ================================================================

void sendToDashboard(float temperature, float voltage, float current,
                     float ax, float ay, float az, float vibTotal,
                     String status, JsonArray& warnings) {

  if (WiFi.status() != WL_CONNECTED) {

    Serial.println("[HTTP] No WiFi — skipping POST");
    return;
  }

  // =================================================
  // CREATE JSON
  // =================================================

  StaticJsonDocument<512> doc;

  doc["deviceId"]        = "ESP32-001";
  doc["temperature"]     = temperature;
  doc["voltage"]         = voltage;
  doc["current"]         = current;
  doc["status"]          = status;
  doc["predicted_class"] = "normal";
  doc["confidence"]      = 100;

  JsonObject vib = doc.createNestedObject("vibration");

  vib["x"]     = ax;
  vib["y"]     = ay;
  vib["z"]     = az;
  vib["total"] = vibTotal;

  JsonArray wArr = doc.createNestedArray("warnings");

  for (JsonVariant w : warnings) {

    wArr.add(w.as<const char*>());
  }

  // =================================================
  // CONVERT JSON TO STRING
  // =================================================

  String payload;

  serializeJson(doc, payload);

  Serial.println();
  Serial.println("========= JSON PAYLOAD =========");
  Serial.println(payload);

  // =================================================
  // HTTP POST
  // =================================================

  HTTPClient http;

  http.begin(SERVER_URL);

  http.addHeader("Content-Type", "application/json");

  http.setTimeout(4000);

  int code = http.POST(payload);

  // =================================================
  // RESPONSE
  // =================================================

  if (code == 200 || code == 201) {

    Serial.println("[HTTP] Sent to dashboard OK");

  } else {

    Serial.print("[HTTP] POST Failed: ");
    Serial.println(http.errorToString(code));
  }

  http.end();
}
