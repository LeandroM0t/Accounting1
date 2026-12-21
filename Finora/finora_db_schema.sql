CREATE TABLE companies (
    company_id COUNTER PRIMARY KEY,
    name TEXT(200) NOT NULL,
    parent_company_id LONG,
    tax_number TEXT(50),
    email TEXT(254),
    phone TEXT(30),
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_companies_name UNIQUE (name),
    CONSTRAINT fk_companies_parent FOREIGN KEY (parent_company_id)
        REFERENCES companies (company_id)
);

CREATE TABLE clients (
    client_id COUNTER PRIMARY KEY,
    company_id LONG,
    name TEXT(200) NOT NULL,
    email TEXT(254),
    phone TEXT(30),
    tax_number TEXT(50),
    client_type TEXT(20) NOT NULL,
    status TEXT(20) NOT NULL,
    city TEXT(100),
    address MEMO,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_clients_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL
);

CREATE TABLE products (
    product_id COUNTER PRIMARY KEY,
    company_id LONG,
    name TEXT(200) NOT NULL,
    description MEMO,
    unit_price CURRENCY NOT NULL,
    [currency] TEXT(3) NOT NULL,
    is_active YESNO NOT NULL DEFAULT Yes,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_products_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL
);

CREATE TABLE invoices (
    invoice_id COUNTER PRIMARY KEY,
    invoice_number TEXT(50) NOT NULL,
    company_id LONG,
    client_id LONG NOT NULL,
    issue_date DATETIME NOT NULL,
    due_date DATETIME NOT NULL,
    status TEXT(20) NOT NULL,
    [currency] TEXT(3) NOT NULL,
    subtotal CURRENCY NOT NULL,
    tax_rate DOUBLE NOT NULL DEFAULT 0,
    discount CURRENCY NOT NULL DEFAULT 0,
    total CURRENCY NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_invoices_number UNIQUE (invoice_number),
    CONSTRAINT fk_invoices_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id),
    CONSTRAINT fk_invoices_client FOREIGN KEY (client_id)
        REFERENCES clients (client_id)
);

CREATE TABLE invoice_items (
    invoice_item_id COUNTER PRIMARY KEY,
    invoice_id LONG NOT NULL,
    product_id LONG,
    description MEMO NOT NULL,
    quantity DOUBLE NOT NULL,
    unit_price CURRENCY NOT NULL,
    line_total CURRENCY NOT NULL,
    CONSTRAINT fk_invoice_items_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices (invoice_id) ON DELETE CASCADE,
    CONSTRAINT fk_invoice_items_product FOREIGN KEY (product_id)
        REFERENCES products (product_id)
);

CREATE TABLE access_profiles (
    profile_id COUNTER PRIMARY KEY,
    company_id LONG NOT NULL,
    name TEXT(100) NOT NULL,
    description MEMO,
    created_at DATETIME NOT NULL DEFAULT Now(),
    updated_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_profiles_company_name UNIQUE (company_id, name),
    CONSTRAINT fk_profiles_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE CASCADE
);

CREATE TABLE permissions (
    permission_id COUNTER PRIMARY KEY,
    code TEXT(100) NOT NULL,
    description MEMO NOT NULL,
    CONSTRAINT uq_permissions_code UNIQUE (code)
);

CREATE TABLE profile_permissions (
    profile_id LONG NOT NULL,
    permission_id LONG NOT NULL,
    CONSTRAINT pk_profile_permissions PRIMARY KEY (profile_id, permission_id),
    CONSTRAINT fk_profile_permissions_profile FOREIGN KEY (profile_id)
        REFERENCES access_profiles (profile_id) ON DELETE CASCADE,
    CONSTRAINT fk_profile_permissions_permission FOREIGN KEY (permission_id)
        REFERENCES permissions (permission_id) ON DELETE CASCADE
);

CREATE TABLE app_users (
    user_id COUNTER PRIMARY KEY,
    company_id LONG NOT NULL,
    client_id LONG,
    profile_id LONG,
    full_name TEXT(200) NOT NULL,
    email TEXT(254) NOT NULL,
    personal_tax_number TEXT(50),
    status TEXT(20) NOT NULL,
    last_activity_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT Now(),
    updated_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_users_company_email UNIQUE (company_id, email),
    CONSTRAINT fk_users_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE CASCADE,
    CONSTRAINT fk_users_client FOREIGN KEY (client_id)
        REFERENCES clients (client_id) ON DELETE CASCADE,
    CONSTRAINT fk_users_profile FOREIGN KEY (profile_id)
        REFERENCES access_profiles (profile_id) ON DELETE SET NULL
);

CREATE TABLE client_user_permissions (
    user_id LONG NOT NULL,
    permission_id LONG NOT NULL,
    CONSTRAINT pk_client_user_permissions PRIMARY KEY (user_id, permission_id),
    CONSTRAINT fk_client_user_permissions_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_client_user_permissions_permission FOREIGN KEY (permission_id)
        REFERENCES permissions (permission_id) ON DELETE CASCADE
);

CREATE TABLE user_credentials (
    user_id LONG PRIMARY KEY,
    password_hash MEMO NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_credentials_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE CASCADE
);

CREATE TABLE auth_sessions (
    token_hash TEXT(64) PRIMARY KEY,
    user_id LONG NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    last_seen_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE CASCADE
);

CREATE TABLE user_invitations (
    invitation_id COUNTER PRIMARY KEY,
    company_id LONG NOT NULL,
    profile_id LONG,
    email TEXT(254) NOT NULL,
    invited_by LONG,
    status TEXT(20) NOT NULL,
    expires_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT Now(),
    accepted_at DATETIME,
    CONSTRAINT fk_invitations_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE CASCADE,
    CONSTRAINT fk_invitations_profile FOREIGN KEY (profile_id)
        REFERENCES access_profiles (profile_id) ON DELETE SET NULL,
    CONSTRAINT fk_invitations_inviter FOREIGN KEY (invited_by)
        REFERENCES app_users (user_id) ON DELETE SET NULL
);

CREATE TABLE user_preferences (
    user_id LONG PRIMARY KEY,
    language_code TEXT(10) NOT NULL,
    theme TEXT(10) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_preferences_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE CASCADE
);

CREATE TABLE history_events (
    history_id COUNTER PRIMARY KEY,
    company_id LONG NOT NULL,
    actor_user_id LONG,
    actor_name TEXT(200) NOT NULL,
    [action] TEXT(40) NOT NULL,
    resource_type TEXT(60) NOT NULL,
    resource_id TEXT(100),
    result TEXT(20) NOT NULL,
    occurred_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_history_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE CASCADE,
    CONSTRAINT fk_history_actor FOREIGN KEY (actor_user_id)
        REFERENCES app_users (user_id) ON DELETE SET NULL
);

CREATE TABLE payments (
    payment_id COUNTER PRIMARY KEY,
    invoice_id LONG,
    subscription_id LONG,
    client_id LONG NOT NULL,
    amount CURRENCY NOT NULL,
    [currency] TEXT(3) NOT NULL,
    method TEXT(40),
    reference TEXT(100),
    status TEXT(20) NOT NULL,
    paid_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_payments_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices (invoice_id) ON DELETE SET NULL,
    CONSTRAINT fk_payments_client FOREIGN KEY (client_id)
        REFERENCES clients (client_id)
);

CREATE TABLE subscriptions (
    subscription_id COUNTER PRIMARY KEY,
    company_id LONG,
    client_id LONG NOT NULL,
    product_id LONG,
    name TEXT(200) NOT NULL,
    amount CURRENCY NOT NULL,
    [currency] TEXT(3) NOT NULL,
    billing_interval TEXT(20) NOT NULL,
    status TEXT(20) NOT NULL,
    started_at DATETIME NOT NULL DEFAULT Now(),
    next_billing_at DATETIME,
    ended_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_subscriptions_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL,
    CONSTRAINT fk_subscriptions_client FOREIGN KEY (client_id)
        REFERENCES clients (client_id),
    CONSTRAINT fk_subscriptions_product FOREIGN KEY (product_id)
        REFERENCES products (product_id) ON DELETE SET NULL
);

ALTER TABLE payments
    ADD CONSTRAINT fk_payments_subscription FOREIGN KEY (subscription_id)
        REFERENCES subscriptions (subscription_id) ON DELETE SET NULL;

CREATE TABLE logistics_shipments (
    shipment_id COUNTER PRIMARY KEY,
    company_id LONG,
    invoice_id LONG,
    client_id LONG,
    carrier TEXT(120),
    tracking_number TEXT(100),
    status TEXT(30) NOT NULL,
    shipped_at DATETIME,
    delivered_at DATETIME,
    details MEMO NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_shipments_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL,
    CONSTRAINT fk_shipments_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices (invoice_id) ON DELETE SET NULL,
    CONSTRAINT fk_shipments_client FOREIGN KEY (client_id)
        REFERENCES clients (client_id) ON DELETE SET NULL
);

CREATE TABLE agt_submissions (
    submission_id COUNTER PRIMARY KEY,
    company_id LONG,
    invoice_id LONG,
    reference TEXT(100),
    status TEXT(20) NOT NULL,
    request_payload MEMO NOT NULL,
    response_payload MEMO NOT NULL,
    submitted_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_agt_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL,
    CONSTRAINT fk_agt_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices (invoice_id) ON DELETE SET NULL
);

CREATE TABLE workflows (
    workflow_id TEXT(100) PRIMARY KEY,
    company_id LONG,
    created_by LONG,
    name TEXT(200) NOT NULL,
    description MEMO NOT NULL,
    trigger_type TEXT(100) NOT NULL,
    condition MEMO NOT NULL,
    actions MEMO NOT NULL,
    diagram MEMO NOT NULL,
    processed_events MEMO NOT NULL,
    enabled YESNO NOT NULL DEFAULT No,
    created_at DATETIME NOT NULL DEFAULT Now(),
    updated_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_workflows_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE SET NULL,
    CONSTRAINT fk_workflows_creator FOREIGN KEY (created_by)
        REFERENCES app_users (user_id) ON DELETE SET NULL
);

CREATE TABLE workflow_nodes (
    workflow_id TEXT(100) NOT NULL,
    node_id TEXT(100) NOT NULL,
    element_type TEXT(40) NOT NULL,
    label TEXT(200) NOT NULL,
    position_x LONG NOT NULL DEFAULT 0,
    position_y LONG NOT NULL DEFAULT 0,
    configuration MEMO NOT NULL,
    CONSTRAINT pk_workflow_nodes PRIMARY KEY (workflow_id, node_id),
    CONSTRAINT fk_workflow_nodes_workflow FOREIGN KEY (workflow_id)
        REFERENCES workflows (workflow_id) ON DELETE CASCADE
);

CREATE TABLE workflow_edges (
    edge_id COUNTER PRIMARY KEY,
    workflow_id TEXT(100) NOT NULL,
    source_node_id TEXT(100) NOT NULL,
    target_node_id TEXT(100) NOT NULL,
    label TEXT(200),
    configuration MEMO NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_workflow_edges UNIQUE (workflow_id, source_node_id, target_node_id),
    CONSTRAINT fk_workflow_edges_workflow FOREIGN KEY (workflow_id)
        REFERENCES workflows (workflow_id) ON DELETE CASCADE,
    CONSTRAINT fk_workflow_edges_source FOREIGN KEY (workflow_id, source_node_id)
        REFERENCES workflow_nodes (workflow_id, node_id) ON DELETE CASCADE,
    CONSTRAINT fk_workflow_edges_target FOREIGN KEY (workflow_id, target_node_id)
        REFERENCES workflow_nodes (workflow_id, node_id) ON DELETE CASCADE
);

CREATE TABLE workflow_runs (
    run_id TEXT(100) PRIMARY KEY,
    workflow_id TEXT(100),
    workflow_name TEXT(200) NOT NULL,
    trigger_type TEXT(100) NOT NULL,
    event_payload MEMO NOT NULL,
    occurred_at DATETIME NOT NULL DEFAULT Now(),
    result MEMO NOT NULL,
    is_test YESNO NOT NULL DEFAULT No,
    CONSTRAINT fk_workflow_runs_workflow FOREIGN KEY (workflow_id)
        REFERENCES workflows (workflow_id) ON DELETE SET NULL
);

CREATE TABLE workflow_tasks (
    task_id TEXT(100) PRIMARY KEY,
    workflow_id TEXT(100),
    run_id TEXT(100),
    workflow_name TEXT(200) NOT NULL,
    title MEMO NOT NULL,
    detail MEMO NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    completed_at DATETIME,
    is_test YESNO NOT NULL DEFAULT No,
    CONSTRAINT fk_workflow_tasks_workflow FOREIGN KEY (workflow_id)
        REFERENCES workflows (workflow_id) ON DELETE SET NULL,
    CONSTRAINT fk_workflow_tasks_run FOREIGN KEY (run_id)
        REFERENCES workflow_runs (run_id) ON DELETE SET NULL
);

CREATE TABLE notifications (
    notification_id TEXT(100) PRIMARY KEY,
    user_id LONG,
    workflow_id TEXT(100),
    workflow_name TEXT(200),
    message MEMO NOT NULL,
    created_at DATETIME NOT NULL DEFAULT Now(),
    read_at DATETIME,
    is_test YESNO NOT NULL DEFAULT No,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_workflow FOREIGN KEY (workflow_id)
        REFERENCES workflows (workflow_id) ON DELETE SET NULL
);

CREATE TABLE authorization_rules (
    rule_id COUNTER PRIMARY KEY,
    resource_type TEXT(60) NOT NULL,
    http_method TEXT(10) NOT NULL,
    route_pattern TEXT(200) NOT NULL,
    required_permission TEXT(100),
    allowed_user_type TEXT(20) NOT NULL,
    is_active YESNO NOT NULL DEFAULT Yes,
    description MEMO,
    CONSTRAINT uq_authorization_rule UNIQUE (resource_type, http_method, route_pattern)
);

CREATE TABLE authorization_audit (
    audit_id COUNTER PRIMARY KEY,
    user_id LONG,
    rule_id LONG,
    decision TEXT(20) NOT NULL,
    reason MEMO,
    occurred_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT fk_authorization_audit_user FOREIGN KEY (user_id)
        REFERENCES app_users (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_authorization_audit_rule FOREIGN KEY (rule_id)
        REFERENCES authorization_rules (rule_id) ON DELETE SET NULL
);

CREATE TABLE app_state (
    state_id COUNTER PRIMARY KEY,
    company_id LONG NOT NULL,
    state_key TEXT(100) NOT NULL,
    json_data MEMO NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT Now(),
    CONSTRAINT uq_app_state UNIQUE (company_id, state_key),
    CONSTRAINT fk_app_state_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE CASCADE
);

CREATE INDEX ix_clients_company_name ON clients (company_id, name);
CREATE INDEX ix_products_company_name ON products (company_id, name);
CREATE INDEX ix_users_company_status ON app_users (company_id, status);
CREATE INDEX ix_invoices_client_date ON invoices (client_id, issue_date);
CREATE INDEX ix_payments_client_created ON payments (client_id, created_at);
CREATE INDEX ix_subscriptions_status_billing ON subscriptions (status, next_billing_at);
CREATE INDEX ix_shipments_status_created ON logistics_shipments (status, created_at);
CREATE INDEX ix_agt_invoice_created ON agt_submissions (invoice_id, created_at);
CREATE INDEX ix_workflows_company_enabled ON workflows (company_id, enabled);
CREATE INDEX ix_workflow_runs_occurred ON workflow_runs (workflow_id, occurred_at);
CREATE INDEX ix_notifications_user_created ON notifications (user_id, created_at);

INSERT INTO permissions (code, description) VALUES ('dashboard.view', 'View the dashboard');
INSERT INTO permissions (code, description) VALUES ('invoices.view', 'View invoices');
INSERT INTO permissions (code, description) VALUES ('invoices.manage', 'Create and manage invoices');
INSERT INTO permissions (code, description) VALUES ('clients.view', 'View clients');
INSERT INTO permissions (code, description) VALUES ('clients.manage', 'Create and manage clients');
INSERT INTO permissions (code, description) VALUES ('companies.view', 'View company settings');
INSERT INTO permissions (code, description) VALUES ('companies.manage', 'Manage company settings');
INSERT INTO permissions (code, description) VALUES ('products.view', 'View products');
INSERT INTO permissions (code, description) VALUES ('products.manage', 'Create and manage products');
INSERT INTO permissions (code, description) VALUES ('payments.view', 'View payments');
INSERT INTO permissions (code, description) VALUES ('payments.manage', 'Manage payments');
INSERT INTO permissions (code, description) VALUES ('subscriptions.view', 'View subscriptions');
INSERT INTO permissions (code, description) VALUES ('subscriptions.manage', 'Manage subscriptions');
INSERT INTO permissions (code, description) VALUES ('logistics.view', 'View logistics');
INSERT INTO permissions (code, description) VALUES ('logistics.manage', 'Manage logistics');
INSERT INTO permissions (code, description) VALUES ('agt.view', 'View AGT submissions');
INSERT INTO permissions (code, description) VALUES ('agt.manage', 'Manage AGT submissions');
INSERT INTO permissions (code, description) VALUES ('reports.view', 'View reports');
INSERT INTO permissions (code, description) VALUES ('history.view', 'View company activity history');
INSERT INTO permissions (code, description) VALUES ('workflows.view', 'View workflows');
INSERT INTO permissions (code, description) VALUES ('workflows.manage', 'Manage workflows');
INSERT INTO permissions (code, description) VALUES ('users.view', 'View company users');
INSERT INTO permissions (code, description) VALUES ('users.manage', 'Manage company users');
INSERT INTO permissions (code, description) VALUES ('profiles.manage', 'Manage access profiles');
INSERT INTO permissions (code, description) VALUES ('settings.view', 'View application settings');
INSERT INTO permissions (code, description) VALUES ('client_users.view', 'View client portal users');
INSERT INTO permissions (code, description) VALUES ('client_users.manage', 'Manage client portal users');
INSERT INTO permissions (code, description) VALUES ('portal.view', 'View the client portal');

INSERT INTO companies (name, tax_number) VALUES ('Finora Test Company', 'LOCAL-TEST');
INSERT INTO access_profiles (company_id, name, description)
VALUES (1, 'Master', 'Full control over all company modules.');
INSERT INTO access_profiles (company_id, name, description)
VALUES (1, 'Administrator', 'Full access to all company modules.');
INSERT INTO access_profiles (company_id, name, description)
VALUES (1, 'Gestora', 'Manage billing, clients, and reports.');
INSERT INTO access_profiles (company_id, name, description)
VALUES (1, 'Contabilista', 'Manage invoices and view client records.');
INSERT INTO access_profiles (company_id, name, description)
VALUES (1, 'Client portal', 'Read-only access to the client portal.');

INSERT INTO profile_permissions (profile_id, permission_id)
SELECT 1, permission_id FROM permissions;
INSERT INTO profile_permissions (profile_id, permission_id)
SELECT 2, permission_id FROM permissions;
INSERT INTO profile_permissions (profile_id, permission_id)
SELECT 3, permission_id FROM permissions
WHERE code <> 'companies.manage'
  AND code <> 'settings.view';
INSERT INTO profile_permissions (profile_id, permission_id)
SELECT 4, permission_id FROM permissions
WHERE code IN ('dashboard.view', 'invoices.view', 'invoices.manage',
               'clients.view', 'products.view', 'payments.view', 'reports.view');
INSERT INTO profile_permissions (profile_id, permission_id)
SELECT 5, permission_id FROM permissions
WHERE code = 'portal.view';

INSERT INTO app_users (company_id, profile_id, full_name, email, status)
VALUES (1, 1, 'Local Test Administrator', 'admin@finora.local', 'active');
INSERT INTO user_credentials (user_id, password_hash)
VALUES (1, 'LOCAL_TEST_ONLY');

INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('dashboard', 'GET', '/api/v1/dashboard', 'dashboard.view', 'company', 'Read dashboard.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('companies', 'GET', '/api/v1/companies', 'companies.view', 'company', 'Read companies.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('companies', 'POST', '/api/v1/companies', 'companies.manage', 'company', 'Create companies.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('clients', 'GET', '/api/v1/clients', 'clients.view', 'company', 'Read clients.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('clients', 'POST', '/api/v1/clients', 'clients.manage', 'company', 'Create clients.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('products', 'GET', '/api/v1/products', 'products.view', 'company', 'Read products.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('products', 'POST', '/api/v1/products', 'products.manage', 'company', 'Create products.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('invoices', 'GET', '/api/v1/invoices', 'invoices.view', 'company', 'Read invoices.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('invoices', 'POST', '/api/v1/invoices', 'invoices.manage', 'company', 'Create invoices.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('payments', 'GET', '/api/v1/payments', 'payments.view', 'company', 'Read payments.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('payments', 'POST', '/api/v1/payments', 'payments.manage', 'company', 'Create payments.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('subscriptions', 'GET', '/api/v1/subscriptions', 'subscriptions.view', 'company', 'Read subscriptions.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('subscriptions', 'POST', '/api/v1/subscriptions', 'subscriptions.manage', 'company', 'Create subscriptions.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('logistics', 'GET', '/api/v1/logistics', 'logistics.view', 'company', 'Read logistics.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('logistics', 'POST', '/api/v1/logistics', 'logistics.manage', 'company', 'Create logistics records.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('agt', 'GET', '/api/v1/agt', 'agt.view', 'company', 'Read AGT submissions.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('agt', 'POST', '/api/v1/agt', 'agt.manage', 'company', 'Submit AGT records.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('reports', 'GET', '/api/v1/reports', 'reports.view', 'company', 'Read reports.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('history', 'GET', '/api/v1/history', 'history.view', 'company', 'Read history.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('workflows', 'GET', '/api/v1/workflows', 'workflows.view', 'company', 'Read workflows.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('workflows', 'POST', '/api/v1/workflows', 'workflows.manage', 'company', 'Create workflows.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('users', 'GET', '/api/v1/users', 'users.view', 'company', 'Read users.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('users', 'POST', '/api/v1/users', 'users.manage', 'company', 'Create users.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('profiles', 'GET', '/api/v1/profiles', 'users.view|profiles.manage', 'company', 'Read profiles.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('profiles', 'POST', '/api/v1/profiles', 'profiles.manage', 'company', 'Manage profiles.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('client-users', 'GET', '/api/v1/client-users', 'client_users.view', 'company', 'Read client users.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('client-users', 'POST', '/api/v1/client-users', 'client_users.manage', 'company', 'Manage client users.');
INSERT INTO authorization_rules (resource_type, http_method, route_pattern, required_permission, allowed_user_type, description)
VALUES ('portal', 'GET', '/api/v1/portal', 'portal.view', 'client', 'Read client portal.');
