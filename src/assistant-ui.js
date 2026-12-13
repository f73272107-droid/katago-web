import { buildMockReply } from "./assistant.js";

const form = document.querySelector("#assistant-form");
const input = document.querySelector("#assistant-input");
const messages = document.querySelector("#assistant-messages");
const moveNumber = document.querySelector("#move-number");

if (form && input && messages) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    const user = document.createElement("p");
    user.className = "user-question";
    user.textContent = question;
    const reply = document.createElement("p");
    reply.className = "assistant-reply";
    reply.textContent = buildMockReply(question, { moveNumber: Number(moveNumber?.textContent ?? 0) });
    messages.append(user, reply);
    messages.scrollTop = messages.scrollHeight;
    input.value = "";
    input.focus();
  });
}
