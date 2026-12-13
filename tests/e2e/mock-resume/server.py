"""Private E2E-only Ollama endpoint. Never retain prompts or forward them to a model."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DRAFT = {
    "headline": "Museum illustrator",
    "bio": "I illustrate field guides for museums.",
    "skills": ["Illustration", "Watercolor"],
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.reply(200 if self.path == "/health" else 404, {})

    def do_POST(self):
        if self.path != "/api/generate":
            self.reply(404, {"error": "Unsupported operation"})
            return
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if "RAP-FIELD-GUIDE-321" not in data.get("prompt", ""):
            self.reply(503, {"error": "Model unavailable for this fixture"})
            return
        self.reply(200, {
            "model": data["model"],
            "response": json.dumps(DRAFT),
            "done": True,
            "done_reason": "stop",
            "prompt_eval_count": 40,
            "eval_count": 30,
        })

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 11434), Handler).serve_forever()
