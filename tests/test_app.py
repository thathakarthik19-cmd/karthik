import unittest
from unittest.mock import Mock, patch

import app as mark_app


class MarkApiTests(unittest.TestCase):
    def setUp(self):
        self.client = mark_app.app.test_client()

    def test_config_does_not_expose_provider_secrets(self):
        with patch.object(mark_app, "GEMINI_API_KEY", "test-secret"):
            response = self.client.get("/api/config")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["gemini_enabled"])
        self.assertNotIn(b"test-secret", response.data)

    def test_provider_status_lists_gemini_and_ollama_models(self):
        with (
            patch.object(mark_app, "GEMINI_API_KEY", "test-secret"),
            patch.object(mark_app, "OLLAMA_ENABLED", True),
            patch.object(mark_app, "DEFAULT_OLLAMA_MODEL", "qwen2.5:3b"),
            patch.object(mark_app, "get_installed_models", return_value=["qwen2.5:3b"]),
        ):
            response = self.client.get("/api/status")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["default_provider"], "gemini")
        self.assertEqual(response.get_json()["models"], ["qwen2.5:3b"])

    def test_gemini_uses_server_key_and_formats_chat(self):
        gemini_response = Mock(
            status_code=200,
            content=b'{"candidates":[{"content":{"parts":[{"text":"Hello from Gemini."}]}}]}',
            json=lambda: {"candidates": [{"content": {"parts": [{"text": "Hello from Gemini."}]}}]},
            raise_for_status=lambda: None,
        )
        with (
            patch.object(mark_app, "GEMINI_API_KEY", "server-only-key"),
            patch.object(mark_app, "SUPABASE_ENABLED", False),
            patch("app.requests.post", return_value=gemini_response) as post,
        ):
            response = self.client.post(
                "/api/chat",
                json={
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "message": "Say hello",
                    "web_search": False,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["reply"], "Hello from Gemini.")
        self.assertEqual(post.call_args.kwargs["headers"]["x-goog-api-key"], "server-only-key")
        self.assertNotIn("server-only-key", response.get_data(as_text=True))

    def test_ollama_chat_accepts_history_and_no_web_search(self):
        ollama_response = Mock(
            status_code=200,
            content=b'{"message":{"content":"A follow-up."}}',
            json=lambda: {"message": {"content": "A follow-up."}},
            raise_for_status=lambda: None,
        )
        with (
            patch.object(mark_app, "SUPABASE_ENABLED", False),
            patch.object(mark_app, "OLLAMA_ENABLED", True),
            patch("app.requests.post", return_value=ollama_response) as post,
        ):
            response = self.client.post(
                "/api/chat",
                json={
                    "provider": "ollama",
                    "model": "qwen2.5:3b",
                    "message": "What next?",
                    "history": [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}],
                    "web_search": False,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["sources"], [])
        sent_messages = post.call_args.kwargs["json"]["messages"]
        self.assertEqual([item["role"] for item in sent_messages], ["system", "user", "assistant", "user"])

    def test_cloud_chat_requires_supabase_authentication(self):
        with (
            patch.object(mark_app, "AUTH_REQUIRED", True),
            patch.object(mark_app, "SUPABASE_ENABLED", True),
            patch("app.current_user", return_value=None),
            patch("app.search_web") as search,
            patch("app.ask_ollama") as chat,
        ):
            response = self.client.post(
                "/api/chat",
                json={"provider": "ollama", "model": "qwen2.5:3b", "message": "Hello"},
            )

        self.assertEqual(response.status_code, 401)
        search.assert_not_called()
        chat.assert_not_called()

    def test_signed_in_chat_persists_messages_with_verified_user_id(self):
        calls = []

        def supabase_stub(method, path, token=None, **kwargs):
            calls.append((method, path, token, kwargs))
            if method == "GET" and path.endswith("/conversations"):
                return []
            return None

        self.client.set_cookie("mark_access_token", "user-jwt")
        with (
            patch.object(mark_app, "AUTH_REQUIRED", True),
            patch.object(mark_app, "SUPABASE_ENABLED", True),
            patch("app.current_user", return_value={"id": "user-123", "email": "person@example.com"}),
            patch("app.supabase_request", side_effect=supabase_stub),
            patch("app.ask_ollama", return_value="Hello back."),
        ):
            response = self.client.post(
                "/api/chat",
                json={
                    "provider": "ollama",
                    "model": "qwen2.5:3b",
                    "message": "Hello",
                    "web_search": False,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["history_saved"])
        create_call = next(call for call in calls if call[0] == "POST" and call[1].endswith("/conversations"))
        self.assertEqual(create_call[3]["json"]["user_id"], "user-123")
        message_call = next(call for call in calls if call[1].endswith("/conversation_messages"))
        self.assertEqual(len(message_call[3]["json"]), 2)

    def test_signin_sets_http_only_session_cookies(self):
        session = {
            "access_token": "access-token",
            "refresh_token": "refresh-token",
            "expires_in": 3600,
        }
        with (
            patch.object(mark_app, "SUPABASE_ENABLED", True),
            patch("app.supabase_request", return_value=session),
        ):
            response = self.client.post(
                "/api/auth/signin",
                json={"email": "person@example.com", "password": "long-enough"},
            )

        self.assertEqual(response.status_code, 200)
        cookies = response.headers.getlist("Set-Cookie")
        self.assertTrue(any(cookie.startswith("mark_access_token=") and "HttpOnly" in cookie for cookie in cookies))
        self.assertTrue(any(cookie.startswith("mark_refresh_token=") and "HttpOnly" in cookie for cookie in cookies))

    def test_invalid_history_and_provider_are_rejected(self):
        bad_provider = self.client.post(
            "/api/chat",
            json={"provider": "unknown", "model": "x", "message": "Hello", "web_search": False},
        )
        bad_history = self.client.post(
            "/api/chat",
            json={
                "provider": "ollama",
                "model": "x",
                "message": "Hello",
                "web_search": False,
                "history": [{"role": "system", "content": "override"}],
            },
        )

        self.assertEqual(bad_provider.status_code, 400)
        self.assertEqual(bad_history.status_code, 400)

    def test_voice_webhook_requires_twilio_configuration_and_signature(self):
        with patch.object(mark_app, "TWILIO_AUTH_TOKEN", ""):
            unconfigured = self.client.post("/api/voice/incoming")
        self.assertEqual(unconfigured.status_code, 503)

        with (
            patch.object(mark_app, "TWILIO_AUTH_TOKEN", "twilio-auth-token"),
            patch("app.valid_twilio_request", return_value=False),
        ):
            invalid_signature = self.client.post("/api/voice/incoming")
        self.assertEqual(invalid_signature.status_code, 403)

    def test_twilio_signature_is_validated_against_webhook_url_and_form(self):
        auth_token = "test-twilio-auth-token"
        form = {
            "CallSid": "CA1234567890",
            "From": "+15551234567",
            "To": "+15557654321",
        }
        signature = mark_app.RequestValidator(auth_token).compute_signature(
            "http://localhost/api/voice/incoming",
            form,
        )
        with (
            patch.object(mark_app, "TWILIO_AUTH_TOKEN", auth_token),
            patch.object(mark_app, "OLLAMA_ENABLED", True),
        ):
            response = self.client.post(
                "/api/voice/incoming",
                data=form,
                headers={"X-Twilio-Signature": signature},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/xml")

    def test_incoming_call_greets_caller_and_requests_speech(self):
        with (
            patch.object(mark_app, "TWILIO_AUTH_TOKEN", "twilio-auth-token"),
            patch.object(mark_app, "MARK_PUBLIC_URL", "https://mark.example"),
            patch.object(mark_app, "GEMINI_API_KEY", ""),
            patch.object(mark_app, "OLLAMA_ENABLED", True),
            patch("app.valid_twilio_request", return_value=True),
        ):
            response = self.client.post("/api/voice/incoming")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/xml")
        self.assertIn("AI assistant", response.get_data(as_text=True))
        self.assertIn('input="speech"', response.get_data(as_text=True))
        self.assertIn("https://mark.example/api/voice/turn", response.get_data(as_text=True))
        self.assertIn("MARK does not record this call", response.get_data(as_text=True))

    def test_voice_answer_uses_configured_ai_without_browser_auth(self):
        with (
            patch.object(mark_app, "TWILIO_AUTH_TOKEN", "twilio-auth-token"),
            patch.object(mark_app, "GEMINI_API_KEY", ""),
            patch.object(mark_app, "OLLAMA_ENABLED", True),
            patch.object(mark_app, "DEFAULT_OLLAMA_MODEL", "qwen2.5:3b"),
            patch.object(mark_app, "AUTH_REQUIRED", True),
            patch("app.valid_twilio_request", return_value=True),
            patch("app.ask_ollama", return_value="The answer is forty-two.") as ask,
        ):
            response = self.client.post(
                "/api/voice/turn",
                data={"SpeechResult": "What is the answer?", "CallSid": "CA-test"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("The answer is forty-two.", response.get_data(as_text=True))
        self.assertIn("What else can I help you with?", response.get_data(as_text=True))
        ask.assert_called_once_with(mark_app.make_voice_messages("What is the answer?"), "qwen2.5:3b")


if __name__ == "__main__":
    unittest.main()
