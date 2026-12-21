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

    function openPackageDetails(packageName) {
        const details = packageDetails[packageName];
        if (!details) return;
        document.getElementById("packageDetailsTitle").textContent = packageName;
        document.getElementById("packageDetailsDescription").textContent = details.description;
        [
            ["packageBenefits", details.benefits],
            ["packageFeatures", details.features],
            ["packageLimitations", details.limitations]
        ].forEach(([id, values]) => {
            const list = document.getElementById(id);
            list.replaceChildren(...values.map((value) => {
                const item = document.createElement("li");
                item.textContent = value;
                return item;
            }));
        });
        packageDetailsDialog.showModal();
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
        const open = () => openPackageDetails(card.dataset.package);
        card.addEventListener("click", open);
        card.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                open();
            }
        });
    });
    render();
})();
