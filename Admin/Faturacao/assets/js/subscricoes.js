(() => {
    const rows = document.getElementById("subscriptionRows");
    const activityFilter = document.getElementById("subscriptionActivityFilter");
    const paymentFilter = document.getElementById("subscriptionPaymentFilter");
    const dialog = document.getElementById("subscriptionDialog");
    const form = document.getElementById("subscriptionForm");
    const statusDialog = document.getElementById("subscriptionStatusDialog");
    const statusList = document.getElementById("subscriptionStatusList");
    const departmentError = document.getElementById("subscriptionDepartmentError");
    const notification = document.getElementById("subscriptionNotification");
    const packageDetailsDialog = document.getElementById("packageDetailsDialog");
    let currentSubscriptionId = null;
    let editingSubscriptionId = null;

    const subscriptions = [
        { id: 1, name: "Leandro Magalhães", type: "Utilizador", department: "Faturação", package: "Profissional", activity: "active", payment: "paid", duration: 12, nextPayment: "2027-01-15" },
        { id: 2, name: "Finora Test Company", type: "Empresa", department: "Contabilidade", package: "Empresa", activity: "active", payment: "paid", duration: 6, nextPayment: "2027-01-20" },
        { id: 3, name: "Ana Nunes", type: "Utilizador", department: "Logística", package: "Starter", activity: "inactive", payment: "unpaid", duration: 1, nextPayment: "2026-12-30" },
        { id: 4, name: "Make Labs", type: "Empresa", department: "Recursos Humanos", package: "Profissional", activity: "active", payment: "unpaid", duration: 3, nextPayment: "2026-12-01" },
        { id: 5, name: "Carlos Pacavira", type: "Utilizador", department: "Contabilidade", package: "Starter", activity: "active", payment: "paid", duration: 1, nextPayment: "2027-01-10" }
    ];

    const packageDetails = {
        Starter: {
            description: "Uma entrada simples para pequenas equipas que precisam de faturação e clientes.",
            benefits: ["Custo reduzido", "Configuração rápida", "Ideal para pequenas equipas"],
            features: ["Até 5 utilizadores", "1 empresa", "Faturação e clientes", "Suporte por e-mail"],
            limitations: ["Sem todos os departamentos", "Sem relatórios avançados", "Suporte padrão"]
        },
        Profissional: {
            description: "Controlo completo para operações com várias áreas e crescimento.",
            benefits: ["Maior capacidade", "Visão entre departamentos", "Relatórios e histórico"],
            features: ["Até 25 utilizadores", "Até 5 empresas", "Todos os departamentos", "Relatórios e histórico"],
            limitations: ["Não inclui utilizadores ilimitados", "Não inclui suporte prioritário"]
        },
        Empresa: {
            description: "A solução mais completa para estruturas maiores e operações complexas.",
            benefits: ["Escala ilimitada", "Controlo empresarial", "Suporte prioritário"],
            features: ["Utilizadores ilimitados", "Empresas ilimitadas", "Todos os módulos", "Suporte prioritário"],
            limitations: ["Requer configuração empresarial", "Pode exigir onboarding dedicado"]
        },
        Corporativo: {
            description: "Escala para grupos com várias unidades, controlo central e acompanhamento dedicado.",
            benefits: ["Controlo centralizado", "Maior escala", "Onboarding dedicado"],
            features: ["Até 100 utilizadores", "Até 20 empresas", "Controlo centralizado", "Onboarding dedicado"],
            limitations: ["Requer aprovação corporativa", "Pode exigir configuração personalizada"]
        }
    };

    function formatDate(value) {
        return new Intl.DateTimeFormat(document.documentElement.lang || "pt-AO", {
            dateStyle: "medium"
        }).format(new Date(`${value}T00:00:00`));
    }

    function getPlanStatus(item) {
        if (item.payment === "paid") return "paid";
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const nextPayment = new Date(`${item.nextPayment}T00:00:00`);
        const graceEnd = new Date(nextPayment);
        graceEnd.setDate(graceEnd.getDate() + 15);
        if (today > graceEnd) return "expired";
        return "expiring";
    }

    function planStatusLabel(status) {
        return status === "paid"
            ? "Pago"
            : status === "expiring"
                ? "Prestes a expirar"
                : "Expirado";
    }

    function render() {
        const activity = activityFilter.value;
        const payment = paymentFilter.value;
        const filtered = subscriptions.filter((item) =>
            (activity === "all" || item.activity === activity)
            && (payment === "all" || item.payment === payment));

        rows.replaceChildren();
        filtered.forEach((item) => {
            const row = document.createElement("tr");
            row.tabIndex = 0;
            row.dataset.subscriptionId = String(item.id);
            const values = [
                item.name,
                item.type,
                item.department,
                item.package,
                item.activity === "active" ? "Activo" : "Inactivo",
                item.payment === "paid" ? "Pago" : "Não pago",
                formatDate(item.nextPayment)
            ];
            values.forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.append(cell);
            });
            rows.append(row);

            const statusCell = document.createElement("td");
            const status = getPlanStatus(item);
            const bulb = document.createElement("span");
            bulb.className = `subscription-status-bulb is-${status}`;
            bulb.title = planStatusLabel(status);
            bulb.setAttribute("aria-label", planStatusLabel(status));
            statusCell.append(bulb);
            row.append(statusCell);
        });

        const expiredCount = subscriptions.filter((item) =>
            getPlanStatus(item) === "expired").length;
        const expiringCount = subscriptions.filter((item) =>
            getPlanStatus(item) === "expiring").length;
        notification.hidden = expiredCount === 0 && expiringCount === 0;
        notification.classList.toggle("is-expired", expiredCount > 0);
        notification.textContent = expiredCount > 0
            ? expiredCount === 1
                ? "1 subscrição expirou. Uma notificação foi enviada ao utilizador após os 15 dias de tolerância."
                : `${expiredCount} subscrições expiraram. Uma notificação foi enviada aos utilizadores após os 15 dias de tolerância.`
            : expiringCount === 1
                ? "1 subscrição está perto de expirar. A notificação será enviada ao utilizador."
                : `${expiringCount} subscrições estão perto de expirar. As notificações serão enviadas aos utilizadores.`;
    }

    function openStatus(id) {
        currentSubscriptionId = Number(id);
        const item = subscriptions.find((record) => record.id === Number(id));
        if (!item) return;
        document.getElementById("subscriptionStatusTitle").textContent = item.name;
        document.getElementById("subscriptionStatusDescription").textContent =
            `${item.type} · ${item.department}`;
        const values = [
            ["Pacote", item.package],
            ["Estado", item.activity === "active" ? "Activo" : "Inactivo"],
            ["Pagamento", item.payment === "paid" ? "Pago" : "Não pago"],
            ["Próximo pagamento", formatDate(item.nextPayment)],
            ["Duração", item.duration === 1 ? "1 mês" : `${item.duration} meses`],
            ["Estado do plano", planStatusLabel(getPlanStatus(item))],
            ["Fim da tolerância", formatDate(new Date(
                new Date(`${item.nextPayment}T00:00:00`).getTime() + 15 * 86400000
            ).toISOString().slice(0, 10))],
            ["Notificação", getPlanStatus(item) === "expired"
                ? "Plano expirado — foi enviada uma notificação ao utilizador."
                : getPlanStatus(item) === "expiring"
                    ? "O plano está perto de expirar — uma notificação será enviada."
                    : "Sem aviso pendente."]
        ];
        statusList.replaceChildren();
        values.forEach(([label, value]) => {
            const group = document.createElement("div");
            const term = document.createElement("dt");
            term.textContent = label;
            const description = document.createElement("dd");
            description.textContent = value;
            group.append(term, description);
            statusList.append(group);
        });
        statusDialog.showModal();
    }

    function populateForm(item) {
        form.reset();
        departmentError.textContent = "";
        document.getElementById("subscriptionName").value = item.name;
        document.getElementById("subscriptionType").value = item.type;
        document.getElementById("subscriptionPackage").value = item.package;
        document.getElementById("subscriptionActivity").value = item.activity;
        document.getElementById("subscriptionPayment").value = item.payment;
        document.getElementById("subscriptionDuration").value = String(item.duration);
        const departments = item.department.split(",").map((value) => value.trim());
        document.querySelectorAll('input[name="subscriptionDepartment"]').forEach((input) => {
            input.checked = departments.includes(input.value);
        });
    }

    function openEditDialog(item) {
        editingSubscriptionId = item.id;
        populateForm(item);
        document.getElementById("subscriptionDialogTitle").textContent = "Editar subscrição";
        document.querySelector("#subscriptionDialog .dialog-heading p").textContent =
            "Actualize os departamentos, pacote, duração e estado da subscrição.";
        form.querySelector('button[type="submit"]').textContent = "Actualizar subscrição";
        statusDialog.close();
        dialog.showModal();
    }

    function populatePackageCard(card, packageName) {
        const details = packageDetails[packageName];
        if (!details) return;
        card.querySelector(".package-back-description").textContent = details.description;
        [
            ["package-back-benefits", details.benefits],
            ["package-back-features", details.features],
            ["package-back-limitations", details.limitations]
        ].forEach(([id, values]) => {
            const list = card.querySelector(`.${id}`);
            list.replaceChildren(...values.map((value) => {
                const item = document.createElement("li");
                item.textContent = value;
                return item;
            }));
        });
    }

    function togglePackageCard(card) {
        const wasFlipped = card.classList.contains("is-flipped");
        const packageGrid = card.closest(".package-grid");
        document.querySelectorAll(".package-card.is-flipped").forEach((openCard) => closePackageCard(openCard));
        if (!wasFlipped) {
            populatePackageCard(card, card.dataset.package);
            const bounds = card.getBoundingClientRect();
            card.style.setProperty(
                "--focus-origin-x",
                `${bounds.left + bounds.width / 2 - window.innerWidth / 2}px`,
            );
            card.style.setProperty(
                "--focus-origin-y",
                `${bounds.top + bounds.height / 2 - window.innerHeight / 2}px`,
            );
            card.classList.add("is-flipped");
            card.setAttribute("aria-pressed", "true");
            packageGrid.classList.add("is-focused");
            document.body.classList.add("package-focus-open");
        }
    }

    function finishPackageCardClose(card, packageGrid) {
        card.classList.remove("is-returning");
        if (packageGrid?.querySelector(".package-card.is-flipped")) return;
        packageGrid?.classList.remove("is-focused", "is-closing");
        document.body.classList.remove("package-focus-open", "package-focus-closing");
    }

    function closePackageCard(card, restoreFocus = false) {
        if (!card.classList.contains("is-flipped")) return;
        const startBounds = card.getBoundingClientRect();
        const packageGrid = card.closest(".package-grid");

        card.classList.remove("is-flipped");
        card.setAttribute("aria-pressed", "false");
        card.style.setProperty("--tilt-x", "0deg");
        card.style.setProperty("--tilt-y", "0deg");

        if (!packageGrid) {
            document.body.classList.remove("package-focus-open", "package-focus-closing");
            return;
        }

        packageGrid.classList.add("is-closing");
        document.body.classList.add("package-focus-closing");
        if (restoreFocus) {
            card.classList.add("is-returned");
            card.addEventListener("blur", () => card.classList.remove("is-returned"), { once: true });
            card.focus();
        }

        const endBounds = card.getBoundingClientRect();
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reducedMotion || typeof card.animate !== "function") {
            finishPackageCardClose(card, packageGrid);
            return;
        }

        const deltaX = startBounds.left + startBounds.width / 2 - endBounds.left - endBounds.width / 2;
        const deltaY = startBounds.top + startBounds.height / 2 - endBounds.top - endBounds.height / 2;
        const scaleX = startBounds.width / endBounds.width;
        const scaleY = startBounds.height / endBounds.height;
        const targetTransform = getComputedStyle(card).transform;
        card.classList.add("is-returning");

        const animation = card.animate(
            [
                { transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})` },
                { transform: targetTransform },
            ],
            { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
        animation.addEventListener("finish", () => finishPackageCardClose(card, packageGrid), { once: true });
    }

    document.getElementById("openSubscriptionDialog").addEventListener("click", () => {
        editingSubscriptionId = null;
        form.reset();
        departmentError.textContent = "";
        document.getElementById("subscriptionDialogTitle").textContent = "Nova subscrição";
        document.querySelector("#subscriptionDialog .dialog-heading p").textContent =
            "Selecione um ou vários departamentos, o pacote e os dados da subscrição.";
        form.querySelector('button[type="submit"]').textContent = "Criar subscrição";
        dialog.showModal();
    });
    document.getElementById("closeSubscriptionDialog").addEventListener("click", () => dialog.close());
    document.getElementById("cancelSubscriptionDialog").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
    statusDialog.addEventListener("click", (event) => {
        if (event.target === statusDialog) statusDialog.close();
    });

    document.getElementById("editSubscription").addEventListener("click", () => {
        const item = subscriptions.find((record) => record.id === currentSubscriptionId);
        if (item) openEditDialog(item);
    });
    document.getElementById("clearSubscription").addEventListener("click", () => {
        editingSubscriptionId = null;
        form.reset();
        departmentError.textContent = "";
        document.getElementById("subscriptionDialogTitle").textContent = "Nova subscrição";
        form.querySelector('button[type="submit"]').textContent = "Criar subscrição";
        statusDialog.close();
        dialog.showModal();
    });
    document.getElementById("updateSubscription").addEventListener("click", () => {
        const item = subscriptions.find((record) => record.id === currentSubscriptionId);
        if (item) openEditDialog(item);
    });
    document.getElementById("deleteSubscription").addEventListener("click", () => {
        const index = subscriptions.findIndex((record) => record.id === currentSubscriptionId);
        if (index < 0) return;
        subscriptions.splice(index, 1);
        statusDialog.close();
        currentSubscriptionId = null;
        render();
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const selectedDepartments = [...document.querySelectorAll(
            'input[name="subscriptionDepartment"]:checked'
        )].map((input) => input.value);
        if (!selectedDepartments.length) {
            departmentError.textContent = "Seleccione pelo menos um departamento.";
            document.querySelector('input[name="subscriptionDepartment"]').focus();
            return;
        }
        departmentError.textContent = "";
        const duration = Number(document.getElementById("subscriptionDuration").value);
        const nextPayment = new Date();
        nextPayment.setMonth(nextPayment.getMonth() + duration);
        const subscription = {
            id: Date.now(),
            name: document.getElementById("subscriptionName").value.trim(),
            type: document.getElementById("subscriptionType").value,
            department: selectedDepartments.join(", "),
            package: document.getElementById("subscriptionPackage").value,
            activity: document.getElementById("subscriptionActivity").value,
            payment: document.getElementById("subscriptionPayment").value,
            duration,
            nextPayment: nextPayment.toISOString().slice(0, 10)
        };
        if (editingSubscriptionId !== null) {
            const index = subscriptions.findIndex((item) => item.id === editingSubscriptionId);
            if (index >= 0) subscriptions[index] = { ...subscriptions[index], ...subscription };
        } else {
            subscriptions.unshift({ id: Date.now(), ...subscription });
        }
        editingSubscriptionId = null;
        form.reset();
        dialog.close();
        render();
    });

    rows.addEventListener("click", (event) => {
        const row = event.target.closest("tr[data-subscription-id]");
        if (row) openStatus(row.dataset.subscriptionId);
    });
    rows.addEventListener("keydown", (event) => {
        const row = event.target.closest("tr[data-subscription-id]");
        if (row && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            openStatus(row.dataset.subscriptionId);
        }
    });
    activityFilter.addEventListener("change", render);
    paymentFilter.addEventListener("change", render);
    document.querySelectorAll(".package-card").forEach((card) => {
        card.setAttribute("aria-pressed", "false");
        const open = () => togglePackageCard(card);
        card.addEventListener("click", open);
        card.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                open();
            }
        });
        card.querySelector(".package-card-close").addEventListener("click", (event) => {
            event.stopPropagation();
            closePackageCard(card, true);
        });
        card.addEventListener("pointermove", (event) => {
            if (card.classList.contains("is-flipped")) return;
            const rect = card.getBoundingClientRect();
            const x = (event.clientX - rect.left) / rect.width;
            const y = (event.clientY - rect.top) / rect.height;
            card.style.setProperty("--tilt-x", `${(0.5 - y) * 11}deg`);
            card.style.setProperty("--tilt-y", `${(x - 0.5) * 11}deg`);
            card.style.setProperty("--glare-x", `${x * 100}%`);
            card.style.setProperty("--glare-y", `${y * 100}%`);
        });
        card.addEventListener("pointerleave", () => {
            card.style.setProperty("--tilt-x", "0deg");
            card.style.setProperty("--tilt-y", "0deg");
            card.style.setProperty("--glare-x", "50%");
            card.style.setProperty("--glare-y", "50%");
        });
    });
    document.addEventListener("click", (event) => {
        if (!document.body.classList.contains("package-focus-open")
            || event.target.closest(".package-card.is-flipped")) return;
        document.querySelectorAll(".package-card.is-flipped").forEach((openCard) => closePackageCard(openCard));
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !document.body.classList.contains("package-focus-open")) return;
        const focusedCard = document.querySelector(".package-card.is-flipped");
        if (!focusedCard) return;
        closePackageCard(focusedCard, true);
    });
    render();
})();
