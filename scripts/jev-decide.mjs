#!/usr/bin/env node
import fs from "node:fs";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

let payload;
try {
  const file = arg("--file");
  payload = JSON.parse(file ? fs.readFileSync(file, "utf8") : fs.readFileSync(0, "utf8"));
} catch (error) {
  console.error(JSON.stringify({ error: "invalid_decision_payload", detail: error.message }));
  process.exit(2);
}
if (!payload || typeof payload.state === "undefined" || !payload.questions) {
  console.error(JSON.stringify({ error: "payload_requires_state_and_questions" }));
  process.exit(2);
}

const apiKey = process.env.JEV_API_KEY;
if (!apiKey) {
  console.error(JSON.stringify({ error: "JEV_API_KEY_not_set", hint: "Add JEV_API_KEY as an OpenHands secret or environment variable." }));
  process.exit(2);
}

const url = arg("--url") || process.env.JEV_API_URL || "https://api.typesafe.ai/v1/systemone";
const model = arg("--model") || payload.model || process.env.JEV_MODEL || "jev-latest";
const body = { ...payload, model };

const response = await fetch(url, {
  method: "POST",
  headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const text = await response.text();
if (!response.ok) {
  console.error(JSON.stringify({ error: "jev_request_failed", status: response.status, body: text.slice(0, 2000) }));
  process.exit(1);
}
process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
