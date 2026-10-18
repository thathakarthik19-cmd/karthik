import threading
import tkinter as tk
from tkinter import scrolledtext

import requests

# Voice output is optional. The chat still works without pyttsx3.
try:
    import pyttsx3

    voice_engine = pyttsx3.init()
    voice_engine.setProperty("rate", 175)
    voice_engine.setProperty("volume", 1.0)
except Exception:
    voice_engine = None

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL = "qwen2.5:3b"
SYSTEM_PROMPT = (
    "You are MARK, a helpful personal AI assistant. "
    "Reply in English only. Do not use other languages. "
    "Keep answers short and clear, usually one to three sentences."
)

conversation = [{"role": "system", "content": SYSTEM_PROMPT}]
voice_lock = threading.Lock()

# Global UI elements for use by background workers.
chat = None
send_button = None
message_entry = None
status_text = None
root = None


def speak(text):
    """Speak a reply without freezing the desktop window."""
    if voice_engine is None:
        return

    def speak_worker():
        try:
            with voice_lock:
                voice_engine.say(text)
                voice_engine.runAndWait()
        except Exception:
            pass

    threading.Thread(target=speak_worker, daemon=True).start()


def add_message(speaker_name, text):
    if chat is None:
        return

    chat.configure(state="normal")
    chat.insert("end", speaker_name + "\n", "speaker")
    chat.insert("end", text + "\n\n", "message")
    chat.configure(state="disabled")
    chat.see("end")


def set_busy(busy):
    if send_button is None or message_entry is None or status_text is None:
        return

    send_button.configure(state="disabled" if busy else "normal")
    message_entry.configure(state="disabled" if busy else "normal")
    status_text.set("MARK is thinking..." if busy else "Ready")


def send_message(event=None):
    user_text = message_entry.get().strip()
    if not user_text:
        return "break"

    message_entry.delete(0, "end")
    add_message("YOU", user_text)
    conversation.append({"role": "user", "content": user_text})
    set_busy(True)

    messages = list(conversation)
    threading.Thread(target=ask_ollama, args=(messages,), daemon=True).start()
    return "break"


def ask_ollama(messages):
    try:
        response = requests.post(
            OLLAMA_URL,
            json={
                "model": MODEL,
                "messages": messages,
                "stream": False,
                "options": {
                    "temperature": 0.2,
                    "num_predict": 120,
                },
            },
            timeout=300,
        )
        response.raise_for_status()
        reply = response.json()["message"]["content"].strip()
        if not reply:
            reply = "I didn't receive a reply. Please try again."

        conversation.append({"role": "assistant", "content": reply})
        if len(conversation) > 21:
            conversation[:] = [conversation[0]] + conversation[-20:]

        if root is not None:
            root.after(0, add_message, "MARK", reply)
            root.after(0, set_busy, False)
            root.after(0, speak, reply)
    except requests.RequestException as exc:
        error_message = "I can't reach Ollama right now. Please check that it is running."
        if root is not None:
            root.after(0, add_message, "MARK", error_message)
            root.after(0, set_busy, False)
        else:
            print(f"Ollama error: {exc}")
    except (KeyError, ValueError, TypeError) as exc:
        error_message = "I got an unexpected response from Ollama. Please try again."
        if root is not None:
            root.after(0, add_message, "MARK", error_message)
            root.after(0, set_busy, False)
        else:
            print(f"Ollama response error: {exc}")


def build_ui():
    global chat, send_button, message_entry, status_text, root

    root = tk.Tk()
    root.title("MARK")
    root.geometry("700x500")
    root.minsize(500, 350)

    frame = tk.Frame(root, padx=12, pady=12)
    frame.pack(fill="both", expand=True)

    chat = scrolledtext.ScrolledText(frame, wrap="word", state="disabled")
    chat.tag_configure("speaker", font=("TkDefaultFont", 10, "bold"))
    chat.tag_configure("message", font=("TkDefaultFont", 10))
    chat.pack(fill="both", expand=True, pady=(0, 10))

    status_text = tk.StringVar(value="Ready")
    status_bar = tk.Label(frame, textvariable=status_text, anchor="w")
    status_bar.pack(fill="x")

    input_frame = tk.Frame(frame)
    input_frame.pack(fill="x")

    message_entry = tk.Entry(input_frame)
    message_entry.pack(side="left", fill="x", expand=True)
    message_entry.bind("<Return>", send_message)

    send_button = tk.Button(input_frame, text="Send", command=send_message)
    send_button.pack(side="right", padx=(8, 0))

    root.mainloop()


if __name__ == "__main__":
    build_ui()
