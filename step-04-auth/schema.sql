CREATE TABLE IF NOT EXISTS user (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    emailVerified INTEGER NOT NULL,
    image TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session (
    id TEXT PRIMARY KEY,
    expiresAt INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    ipAddress TEXT,
    userAgent TEXT,
    userId TEXT NOT NULL,
    activeOrganizationId TEXT,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS account (
    id TEXT PRIMARY KEY,
    accountId TEXT NOT NULL,
    providerId TEXT NOT NULL,
    userId TEXT NOT NULL,
    accessToken TEXT,
    refreshToken TEXT,
    idToken TEXT,
    accessTokenExpiresAt INTEGER,
    refreshTokenExpiresAt INTEGER,
    scope TEXT,
    password TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS verification (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER,
    updatedAt INTEGER
);

CREATE TABLE IF NOT EXISTS organization (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    logo TEXT,
    createdAt INTEGER NOT NULL,
    metadata TEXT
);

CREATE TABLE IF NOT EXISTS member (
    id TEXT PRIMARY KEY,
    organizationId TEXT NOT NULL,
    userId TEXT NOT NULL,
    role TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    FOREIGN KEY (organizationId) REFERENCES organization(id) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invitation (
    id TEXT PRIMARY KEY,
    organizationId TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT,
    status TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    inviterId TEXT NOT NULL,
    FOREIGN KEY (organizationId) REFERENCES organization(id) ON DELETE CASCADE,
    FOREIGN KEY (inviterId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthClient (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    name TEXT NOT NULL,
    secret TEXT NOT NULL,
    clientId TEXT NOT NULL,
    clientSecret TEXT NOT NULL,
    clientDiscoveryId TEXT,
    disabled INTEGER NOT NULL DEFAULT 0,
    skipConsent INTEGER NOT NULL DEFAULT 0,
    enableEndSession INTEGER NOT NULL DEFAULT 0,
    subjectType TEXT NOT NULL DEFAULT "public",
    scopes TEXT,
    clientCredentialsScopes TEXT,
    uri TEXT,
    icon TEXT,
    contacts TEXT,
    tos TEXT,
    policy TEXT,
    softwareId TEXT,
    softwareVersion TEXT,
    softwareStatement TEXT,
    redirectUris TEXT,
    postLogoutRedirectUris TEXT,
    backchannelLogoutUri TEXT,
    backchannelLogoutSessionRequired INTEGER NOT NULL DEFAULT 0,
    tokenEndpointAuthMethod TEXT NOT NULL DEFAULT "client_secret_basic",
    grantTypes TEXT,
    responseTypes TEXT,
    requirePKCE INTEGER NOT NULL DEFAULT 0,
    dpopBoundAccessTokens INTEGER NOT NULL DEFAULT 0,
    referenceId TEXT,
    metadata TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthResource (
    identifier TEXT PRIMARY KEY,
    allowedScopes TEXT,
    disabled INTEGER NOT NULL DEFAULT 0,
    customClaims TEXT,
    accessTokenTtl INTEGER,
    refreshTokenTtl INTEGER,
    signingAlgorithm TEXT,
    signingKeyId TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauthClientResource (
    clientId TEXT NOT NULL,
    resourceId TEXT NOT NULL,
    PRIMARY KEY (clientId, resourceId),
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE,
    FOREIGN KEY (resourceId) REFERENCES oauthResource(identifier) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthRefreshToken (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    userId TEXT NOT NULL,
    token TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthAccessToken (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    userId TEXT NOT NULL,
    token TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    sessionId TEXT,
    referenceId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    refreshId TEXT,
    revoked INTEGER NOT NULL DEFAULT 0,
    confirmation INTEGER NOT NULL DEFAULT 0,
    scopes TEXT,
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthConsent (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    userId TEXT NOT NULL,
    selected INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL,
    postLogin INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthClientAssertion (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    assertion TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS jwks (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    publicKey TEXT NOT NULL,
    privateKey TEXT,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(id) ON DELETE CASCADE
);
