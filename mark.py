
import requests

# MARK voice engine is optional so the CLI still works without a TTS install.
try:
    import pyttsx3

    engine = pyttsx3.init()
    engine.setProperty("rate", 175)
    engine.setProperty("volume", 1.0)
except Exception:
    engine = None


def speak(text):
    if engine is None:
        return

    try:
        engine.say(text)
        engine.runAndWait()
    except Exception as e:
        print("Voice error:", e)

# Optional text-to-speech support
try:
    import pyttsx3

    speaker = pyttsx3.init()
    speaker.setProperty("rate", 175)
except Exception as error:
    speaker = None
    print("Speech output unavailable:", error)

# Optional microphone support
try:
    import speech_recognition as sr
except ImportError:
    sr = None


# ---------- SETTINGS ----------

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL = "qwen2.5:3b"

SYSTEM_PROMPT = """
You are MARK, my personal AI assistant.

Rules:
1. Respond in English only.
2. Do not use any other language.
3. Use simple, clear English.
4. Keep normal answers to 1-3 sentences.
5. Follow the user's requested response length.
6. Be helpful with coding, studies, planning, and daily tasks.
7. Never claim an action happened unless it actually happened.
8. You are an AI assistant, not a human.
"""

messages = [
    {"role": "system", "content": SYSTEM_PROMPT}
]


# ---------- SPEAKING ----------

def say(text):
    """Display and speak MARK's reply."""
    print(f"\nMARK: {text}\n")

    if speaker is not None:
        try:
            speaker.say(text)
            speaker.runAndWait()
        except Exception as error:
            print("Speech error:", error)


# ---------- AI CHAT ----------

def ask_mark(user_text):
    """Send a message to the local Ollama model."""
    messages.append({"role": "user", "content": user_text})

    try:
        response = requests.post(
            OLLAMA_URL,
            json={
                "model": MODEL,
                "messages": messages,
                "stream": False,
                "options": {
                    "temperature": 0.2,
                    "num_predict": 100
                }
            },
            timeout=300
        )

        response.raise_for_status()
        answer = response.json()["message"]["content"].strip()

        reply = response.json()["message"]["content"].strip()

        print("MARK:", reply)
        speak(reply)
        
        messages.append({
            "role": "assistant",
            "content": answer
        })

        # Keep recent conversation context manageable.
        if len(messages) > 21:
            messages[:] = [messages[0]] + messages[-20:]

        say(answer)

    except requests.RequestException as error:
        messages.pop()
        say("I cannot connect to Ollama. Please check that it is running.")
        print("Technical details:", error)

    except (KeyError, ValueError) as error:
        messages.pop()
        say("I received an unexpected response from Ollama.")
        print("Technical details:", error)


# ---------- MICROPHONE ----------

def listen_once():
    """Record speech and convert it to text."""
    if sr is None:
        say("Speech recognition is not installed.")
        return None

    try:
        recognizer = sr.Recognizer()

        with sr.Microphone() as source:
            say("I'm listening. Please speak.")
            recognizer.adjust_for_ambient_noise(
                source,
                duration=0.5
            )
            audio = recognizer.listen(
                source,
                timeout=8,
                phrase_time_limit=15
            )

        print("Recognizing speech...")
        spoken_text = recognizer.recognize_google(audio)

        print("You said:", spoken_text)
        return spoken_text

    except sr.WaitTimeoutError:
        say("I didn't hear anything. Please try again.")

    except sr.UnknownValueError:
        say("Sorry, I couldn't understand your speech.")

    except sr.RequestError as error:
        say("The online speech recognition service is unavailable.")
        print("Technical details:", error)

    except Exception as error:
        say("I couldn't access the microphone. Check PyAudio and microphone settings.")
        print("Technical details:", error)

    return None


# ---------- COMMANDS ----------

def handle_command(user_text):
    command = user_text.strip()
    lower = command.lower()

    if lower in {"/exit", "exit", "quit"}:
        say("Goodbye! See you again.")
        return False

    if lower == "/help":
        print("""
MARK COMMANDS

/listen  - Speak to MARK using your microphone
/voice   - Test spoken replies
/search  - Search the web
/help    - Show this help message
/exit    - Close MARK

Any other text will be sent to the AI.
""")
        return True

    if lower == "/voice":
        say("Hello! I'm MARK, your personal AI assistant.")
        return True

    if lower == "/listen":
        spoken_text = listen_once()

        if spoken_text:
            ask_mark(spoken_text)

        return True

    if lower.startswith("/search "):
        query = command[len("/search "):].strip()

        if query:
            url = (
                "https://www.google.com/search?q="
                + requests.utils.quote(query)
            )

            import webbrowser
            webbrowser.open(url)
            say("I've opened your search in the browser.")
        else:
            say("Please provide something to search for.")

        return True

    if lower.startswith("/"):
        say("Unknown command. Type /help to see available commands.")
        return True

    ask_mark(command)
    return True


# ---------- START MARK ----------

def main():
    print("=" * 45)
    print("       MARK PERSONAL AI ASSISTANT")
    print("=" * 45)
    print("English-only mode enabled.")
    print("Type /help for commands or /exit to close.\n")

    try:
        while True:
            try:
                user_text = input("You: ").strip()
            except EOFError:
                break

            if not user_text:
                continue

            if not handle_command(user_text):
                break

    except KeyboardInterrupt:
        print("\nMARK stopped.")

    finally:
        if speaker is not None:
            try:
                speaker.stop()
            except Exception:
                pass


if __name__ == "__main__":
    main()
