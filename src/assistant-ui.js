import { buildMockReply } from "./assistant.js";

const form = document.querySelector("#assistant-form");
const input = document.querySelector("#assistant-input");
const messages = document.querySelector("#assistant-messages");
const sendButton = form?.querySelector('button[type="submit"]');
const modeLabel = document.querySelector("#assistant-mode");

function addMessage(className, content) {
  const element = document.createElement("p");
  element.className = className;
  element.textContent = content;
  messages.append(element);
  messages.scrollTop = messages.scrollHeight;
}

if (form && input && messages) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) {
      addMessage("assistant-warning", "请先输入问题。");
      return;
    }
    if (question.length > 500) {
      addMessage("assistant-warning", "问题不能超过500个字符。");
      return;
    }

    addMessage("user-question", question);
    input.value = "";
    input.disabled = true;
    if (sendButton) sendButton.disabled = true;
    addMessage("assistant-pending", "正在请求助手……");

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question })
      });
      const data = await response.json();
      messages.querySelector(".assistant-pending")?.remove();
      if (!response.ok) throw new Error(data.error || "助手请求失败。");
      addMessage("assistant-reply", data.answer || "助手没有返回内容。");
      if (modeLabel) modeLabel.textContent = data.mode === "gemma" ? "Gemma 实时回答" : "模拟备用模式";
      if (data.warning) addMessage("assistant-warning", data.warning);
    } catch (error) {
      messages.querySelector(".assistant-pending")?.remove();
      addMessage("assistant-reply", buildMockReply(question));
      if (modeLabel) modeLabel.textContent = "本地模拟备用模式";
      addMessage("assistant-warning", "Node.js 助手接口当前不可访问，已使用本地模拟回答。");
    } finally {
      input.disabled = false;
      if (sendButton) sendButton.disabled = false;
      input.focus();
    }
  });
}
