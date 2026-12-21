(() => {
    const supportForm = document.getElementById("supportForm");
    const supportChatForm = document.getElementById("supportChatForm");
    const supportChatToggle = document.getElementById("supportChatToggle");
    const supportChatPanel = document.getElementById("supportChatPanel");
    const supportChatMessage = document.getElementById("supportChatMessage");
    const supportFeedback = document.getElementById("supportFeedback");
    const supportChatFeedback = document.getElementById("supportChatFeedback");
    const supportName = document.getElementById("supportName");
    const supportEmail = document.getElementById("supportEmail");
    const supportTopic = document.getElementById("supportTopic");
    const supportChatClose = document.getElementById("supportChatClose");
    const supportChatFormLink = document.querySelector(".support-chat-form-link");

    if (!supportForm || !supportChatForm || !supportChatToggle || !supportChatPanel
        || !supportChatMessage || !supportFeedback || !supportChatFeedback || !supportName || !supportEmail
        || !supportTopic || !supportChatClose || !supportChatFormLink) {
        return;
    }

    function openEmailDraft({ name, email, topic, message }) {
        const subject = `Finora | ${topic}`;
        const body = [
            `Nome: ${name}`,
            `Email para resposta: ${email}`,
            `Assunto: ${topic}`,
            "",
            message
        ].join("\n");
        window.location.href = `mailto:billing@finora.ao?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        const feedback = "Foi preparado um rascunho de email. Reveja-o e envie-o no seu programa de email; a mensagem ainda não foi entregue à Finora.";
        supportFeedback.textContent = feedback;
        supportChatFeedback.textContent = feedback;
    }

    document.querySelectorAll(".support-topic-card").forEach((card) => {
        card.addEventListener("click", () => {
            supportTopic.value = card.dataset.topic;
            supportTopic.focus();
            supportTopic.scrollIntoView({ behavior: "smooth", block: "center" });
        });
    });

    supportForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!supportForm.reportValidity()) return;
        openEmailDraft({
            name: supportName.value.trim(),
            email: supportEmail.value.trim(),
            topic: supportTopic.value,
            message: document.getElementById("supportMessage").value.trim()
        });
    });

    function setChatOpen(open) {
        supportChatPanel.hidden = !open;
        supportChatToggle.setAttribute("aria-expanded", String(open));
        if (open) supportChatMessage.focus();
    }

    supportChatToggle.addEventListener("click", () => {
        setChatOpen(supportChatPanel.hidden);
    });
    supportChatClose.addEventListener("click", () => setChatOpen(false));
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !supportChatPanel.hidden) setChatOpen(false);
    });
    supportChatFormLink.addEventListener("click", () => setChatOpen(false));

    supportChatForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!supportChatForm.reportValidity()) return;
        openEmailDraft({
            name: supportName.value.trim() || "Utilizador Finora",
            email: supportEmail.value.trim() || "Não indicado",
            topic: "Pedido de apoio por conversa",
            message: supportChatMessage.value.trim()
        });
    });

    window.finoraAuth?.ready.then((user) => {
        if (!user) return;
        supportName.value = user.fullName || "";
        supportEmail.value = user.email || "";
    });
})();
