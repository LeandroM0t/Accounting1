(() => {
  const developmentPorts = new Set(["5500", "8765"]);
  const apiOrigin = window.FINORA_API_ORIGIN
    || (developmentPorts.has(window.location.port)
      ? `${window.location.protocol}//${window.location.hostname}:3001`
      : window.location.origin);
  const apiBase = `${apiOrigin}/api/v1`;
  const demoUsers = [
    {
      id: 1,
      fullName: "Utilizador de demonstração",
      email: "utilizador@example.invalid",
      status: "active",
      profileId: 1,
      profileName: "Leitura",
      createdAt: "2026-01-15T09:00:00Z",
      lastActivityAt: "2026-11-29T09:00:00Z",
    },
  ];
  const demoPermissions = [
    "dashboard.view", "invoices.view", "clients.view", "companies.view",
    "products.view", "payments.view", "subscriptions.view", "logistics.view",
    "agt.view", "reports.view", "history.view", "workflows.view", "users.view",
    "client_users.view", "portal.view",
  ].map((code) => ({ code, description: code }));
  const demoReadResponses = new Map([
    ["/users", { data: demoUsers }],
    ["/companies", {
      data: [{
        id: 1,
        parentCompanyId: null,
        name: "Empresa de demonstração",
        taxNumber: "000000000",
        email: "empresa@example.invalid",
        phone: null,
        hierarchyDepth: 0,
      }],
    }],
    ["/clients", {
      data: [
        { id: 1, name: "Cliente de demonstração A", email: "cliente.a@example.invalid", phone: null, taxNumber: "111111111", type: "Empresa", status: "Activo", city: "Luanda", address: null },
        { id: 2, name: "Cliente de demonstração B", email: "cliente.b@example.invalid", phone: null, taxNumber: "111111112", type: "Empresa", status: "Activo", city: "Luanda", address: null },
        { id: 3, name: "Cliente de demonstração C", email: "cliente.c@example.invalid", phone: null, taxNumber: "111111113", type: "Empresa", status: "Activo", city: "Luanda", address: null },
        { id: 4, name: "Cliente de demonstração D", email: "cliente.d@example.invalid", phone: null, taxNumber: "111111114", type: "Empresa", status: "Activo", city: "Luanda", address: null },
        { id: 5, name: "Cliente de demonstração E", email: "cliente.e@example.invalid", phone: null, taxNumber: "111111115", type: "Empresa", status: "Activo", city: "Luanda", address: null },
        { id: 6, name: "Cliente de demonstração F", email: "cliente.f@example.invalid", phone: null, taxNumber: "111111116", type: "Empresa", status: "Activo", city: "Luanda", address: null },
      ],
    }],
    ["/invoices", {
      data: [
        { id: 1048, invoiceNumber: "INV-2026-1048", companyId: 1, companyName: "Empresa de demonstração", clientId: 1, clientName: "Cliente de demonstração A", clientEmail: "cliente.a@example.invalid", issueDate: "2026-12-01", dueDate: "2026-12-31", status: "Pendente", currency: "Kz", subtotal: 4800, taxRate: 0, discount: 0, total: 4800, createdAt: "2026-12-01T09:00:00Z", items: [] },
        { id: 1047, invoiceNumber: "INV-2026-1047", companyId: 1, companyName: "Empresa de demonstração", clientId: 2, clientName: "Cliente de demonstração B", clientEmail: "cliente.b@example.invalid", issueDate: "2026-12-02", dueDate: "2026-12-08", status: "Pago", currency: "Kz", subtotal: 12500, taxRate: 0, discount: 0, total: 12500, createdAt: "2026-12-02T09:00:00Z", items: [] },
        { id: 1046, invoiceNumber: "INV-2026-1046", companyId: 1, companyName: "Empresa de demonstração", clientId: 3, clientName: "Cliente de demonstração C", clientEmail: "cliente.c@example.invalid", issueDate: "2026-12-03", dueDate: "2026-12-02", status: "Vencido", currency: "Kz", subtotal: 3240, taxRate: 0, discount: 0, total: 3240, createdAt: "2026-12-03T09:00:00Z", items: [] },
        { id: 1045, invoiceNumber: "INV-2026-1045", companyId: 1, companyName: "Empresa de demonstração", clientId: 4, clientName: "Cliente de demonstração D", clientEmail: "cliente.d@example.invalid", issueDate: "2026-12-04", dueDate: "2026-12-10", status: "Pago", currency: "Kz", subtotal: 6750, taxRate: 0, discount: 0, total: 6750, createdAt: "2026-12-04T09:00:00Z", items: [] },
        { id: 1044, invoiceNumber: "INV-2026-1044", companyId: 1, companyName: "Empresa de demonstração", clientId: 5, clientName: "Cliente de demonstração E", clientEmail: "cliente.e@example.invalid", issueDate: "2026-12-05", dueDate: "2026-12-31", status: "Rascunho", currency: "Kz", subtotal: 2400, taxRate: 0, discount: 0, total: 2400, createdAt: "2026-12-05T09:00:00Z", items: [] },
        { id: 1043, invoiceNumber: "INV-2026-1043", companyId: 1, companyName: "Empresa de demonstração", clientId: 6, clientName: "Cliente de demonstração F", clientEmail: "cliente.f@example.invalid", issueDate: "2026-12-06", dueDate: "2026-12-22", status: "Pendente", currency: "Kz", subtotal: 5800, taxRate: 0, discount: 0, total: 5800, createdAt: "2026-12-06T09:00:00Z", items: [] },
      ],
    }],
    ["/profiles", {
      data: [{
        id: 1,
        name: "Leitura",
        description: "Perfil fictício de demonstração.",
        permissions: demoPermissions.map((permission) => permission.code),
      }],
    }],
    ["/permissions", { data: demoPermissions }],
    ["/client-users", {
      data: [{
        id: 1,
        fullName: "Contacto de demonstração",
        personalTaxNumber: "123456789",
        email: "contacto@example.invalid",
        status: "active",
        clientId: 1,
        clientName: "Cliente de demonstração",
        createdAt: new Date().toISOString(),
        permissions: ["dashboard.view", "invoices.view", "payments.view"],
      }],
    }],
    ["/client-users/clients", {
      data: [{ id: 1, name: "Cliente de demonstração" }],
    }],
    ["/client-users/permission-options", {
      data: [
        { code: "dashboard.view", description: "Aceder ao painel" },
        { code: "clients.view", description: "Consultar os dados do cliente" },
        { code: "clients.manage", description: "Actualizar os dados do próprio cliente" },
        { code: "invoices.view", description: "Consultar facturas" },
        { code: "payments.view", description: "Consultar pagamentos" },
        { code: "subscriptions.view", description: "Consultar subscrições" },
        { code: "portal.view", description: "Aceder ao portal do cliente" },
      ],
    }],
    ["/client-users/1", {
      data: {
        user: {
          id: 1,
          fullName: "Contacto de demonstração",
          personalTaxNumber: "123456789",
          email: "contacto@example.invalid",
          status: "active",
          clientId: 1,
          clientName: "Cliente de demonstração",
          createdAt: new Date().toISOString(),
          permissions: ["dashboard.view", "invoices.view", "payments.view"],
        },
        client: {
          name: "Cliente de demonstração",
          email: "cliente@example.invalid",
          phone: "+244 900 000 000",
          taxNumber: "111111111",
          city: "Luanda",
          address: "Rua de demonstração",
        },
        invoices: [{
          id: 1,
          invoiceNumber: "DEMO-001",
          issueDate: "2026-11-01",
          dueDate: "2026-11-30",
          status: "Pendente",
          currency: "AOA",
          total: 12500,
        }],
        subscriptions: [{
          id: 1,
          name: "Plano Finora",
          amount: 12500,
          currency: "AOA",
          billingInterval: "monthly",
          status: "active",
          startedAt: "2026-01-01",
          nextBillingAt: "2026-12-01",
          endedAt: null,
        }],
        payments: [{
          id: 1,
          invoiceNumber: "DEMO-001",
          subscriptionName: "Plano Finora",
          amount: 12500,
          currency: "AOA",
          method: "Transferência",
          reference: "DEMO-PAY-001",
          status: "paid",
          paidAt: "2026-11-02T09:00:00Z",
          createdAt: "2026-11-02T09:00:00Z",
        }],
      },
    }],
    ["/portal", {
      data: {
        fullName: "Utilizador de demonstração",
        client: {
          name: "Cliente de demonstração",
          email: "cliente@example.invalid",
          phone: null,
        },
        invoices: [{
          invoiceNumber: "DEMO-001",
          issueDate: "2026-11-01",
          dueDate: "2026-11-30",
          status: "Pendente",
          currency: "AOA",
          total: 12500,
        }],
      },
    }],
    ["/client-workspace", {
      data: {
        user: {
          id: 1,
          fullName: "Utilizador de demonstração",
          email: "utilizador@example.invalid",
          status: "active",
          clientId: 1,
          clientName: "Cliente de demonstração",
          createdAt: "2026-01-15T09:00:00Z",
          permissions: [
            "dashboard.view", "clients.view", "invoices.view",
            "payments.view", "subscriptions.view", "portal.view",
          ],
        },
        client: {
          name: "Cliente de demonstração",
          email: "cliente@example.invalid",
          phone: "+244 900 000 000",
          taxNumber: "111111111",
          city: "Luanda",
          address: "Rua de demonstração",
        },
        invoices: [{
          id: 1,
          invoiceNumber: "DEMO-001",
          issueDate: "2026-11-01",
          dueDate: "2026-11-30",
          status: "Pendente",
          currency: "AOA",
          total: 12500,
        }],
        subscriptions: [{
          id: 1,
          name: "Plano Finora",
          amount: 12500,
          currency: "AOA",
          billingInterval: "monthly",
          status: "active",
          startedAt: "2026-01-01",
          nextBillingAt: "2026-12-01",
          endedAt: null,
        }],
        payments: [{
          id: 1,
          invoiceNumber: "DEMO-001",
          subscriptionName: "Plano Finora",
          amount: 12500,
          currency: "AOA",
          method: "Transferência",
          reference: "DEMO-PAY-001",
          status: "paid",
          paidAt: "2026-11-02T09:00:00Z",
          createdAt: "2026-11-02T09:00:00Z",
        }],
      },
    }],
    ["/history", {
      data: [
        {
          id: 2,
          actorUserId: 1,
          actorName: "Utilizador de demonstração",
          action: "workflow.created",
          resourceType: "workflows",
          resourceId: "workflow-demo-2",
          result: "success",
          occurredAt: "2026-12-09T08:42:00Z",
        },
        {
          id: 1,
          actorUserId: 1,
          actorName: "Utilizador de demonstração",
          action: "created",
          resourceType: "invoices",
          resourceId: "DEMO-001",
          result: "success",
          occurredAt: "2026-12-08T15:18:00Z",
        },
      ],
      hasMore: false,
      nextCursor: null,
    }],
    ["/messages", { data: [] }],
  ]);

  window.finoraDemoData = {
    clients: demoReadResponses.get("/clients")?.data || [],
    invoices: demoReadResponses.get("/invoices")?.data || [],
  };

  async function request(path, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    if (window.finoraAuth?.isDemoUnavailable) {
      throw new Error("O modo de demonstração só está disponível localmente.");
    }
    if (window.finoraAuth?.isDemo) {
      if (method !== "GET") {
        throw new Error("O modo de demonstração é apenas de leitura.");
      }
      const route = new URL(path, window.location.href).pathname
        .replace("/api/v1", "");
      const response = demoReadResponses.get(route);
      if (!response) {
        throw new Error(`Não existem dados de demonstração para ${route}.`);
      }
      return JSON.parse(JSON.stringify(response));
    }

    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      headers.set("X-Finora-Request", "1");
    }
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      method,
      headers,
      credentials: "include",
    });
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(
        payload?.error?.message
          || payload?.detail
          || `The server returned HTTP ${response.status}.`,
      );
      error.status = response.status;
      error.code = payload?.error?.code;
      throw error;
    }
    return payload;
  }

  window.finoraApi = { baseUrl: apiBase, request };
})();
