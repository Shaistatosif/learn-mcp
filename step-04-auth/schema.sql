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
    clientId TEXT NOT NULL UNIQUE,
    clientSecret TEXT,
    clientDiscoveryId TEXT,
    disabled INTEGER,
    skipConsent INTEGER,
    enableEndSession INTEGER,
    subjectType TEXT,
    scopes TEXT,
    clientCredentialsScopes TEXT,
    userId TEXT,
    createdAt INTEGER,
    updatedAt INTEGER,
    name TEXT,
    uri TEXT,
    icon TEXT,
    contacts TEXT,
    tos TEXT,
    policy TEXT,
    softwareId TEXT,
    softwareVersion TEXT,
    softwareStatement TEXT,
    redirectUris TEXT NOT NULL,
    postLogoutRedirectUris TEXT,
    backchannelLogoutUri TEXT,
    backchannelLogoutSessionRequired INTEGER,
    tokenEndpointAuthMethod TEXT,
    applicationType TEXT,
    jwks TEXT,
    jwksUri TEXT,
    grantTypes TEXT,
    responseTypes TEXT,
    requirePKCE INTEGER,
    dpopBoundAccessTokens INTEGER,
    referenceId TEXT,
    metadata TEXT,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthResource (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    accessTokenTtl INTEGER,
    refreshTokenTtl INTEGER,
    signingAlgorithm TEXT,
    signingKeyId TEXT,
    allowedScopes TEXT,
    customClaims TEXT,
    dpopBoundAccessTokensRequired INTEGER,
    disabled INTEGER,
    createdAt INTEGER,
    updatedAt INTEGER,
    policyVersion INTEGER,
    metadata TEXT
);

CREATE TABLE IF NOT EXISTS oauthClientResource (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    resourceId TEXT NOT NULL,
    metadata TEXT,
    createdAt INTEGER,
    FOREIGN KEY (clientId) REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    FOREIGN KEY (resourceId) REFERENCES oauthResource(identifier) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthRefreshToken (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    clientId TEXT NOT NULL,
    sessionId TEXT,
    userId TEXT NOT NULL,
    referenceId TEXT,
    authorizationCodeId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    revoked INTEGER,
    rotatedAt INTEGER,
    rotationReplayResponse TEXT,
    rotationReplayExpiresAt INTEGER,
    authTime INTEGER,
    confirmation TEXT,
    scopes TEXT NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    FOREIGN KEY (sessionId) REFERENCES session(id) ON DELETE SET NULL,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthAccessToken (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    clientId TEXT NOT NULL,
    sessionId TEXT,
    userId TEXT,
    referenceId TEXT,
    authorizationCodeId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    refreshId TEXT,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    revoked INTEGER,
    confirmation TEXT,
    scopes TEXT NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    FOREIGN KEY (sessionId) REFERENCES session(id) ON DELETE SET NULL,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE,
    FOREIGN KEY (refreshId) REFERENCES oauthRefreshToken(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthConsent (
    id TEXT PRIMARY KEY,
    clientId TEXT NOT NULL,
    userId TEXT,
    referenceId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    scopes TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    FOREIGN KEY (clientId) REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauthClientAssertion (
    id TEXT PRIMARY KEY,
    expiresAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jwks (
    id TEXT PRIMARY KEY,
    publicKey TEXT NOT NULL,
    privateKey TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER,
    alg TEXT,
    crv TEXT
);

CREATE INDEX IF NOT EXISTS oauthClient_userId_idx ON oauthClient (userId);
CREATE INDEX IF NOT EXISTS oauthClientResource_clientId_idx ON oauthClientResource (clientId);
CREATE INDEX IF NOT EXISTS oauthClientResource_resourceId_idx ON oauthClientResource (resourceId);
CREATE INDEX IF NOT EXISTS oauthRefreshToken_clientId_idx ON oauthRefreshToken (clientId);
CREATE INDEX IF NOT EXISTS oauthRefreshToken_sessionId_idx ON oauthRefreshToken (sessionId);
CREATE INDEX IF NOT EXISTS oauthRefreshToken_userId_idx ON oauthRefreshToken (userId);
CREATE INDEX IF NOT EXISTS oauthRefreshToken_authorizationCodeId_idx ON oauthRefreshToken (authorizationCodeId);
CREATE INDEX IF NOT EXISTS oauthAccessToken_clientId_idx ON oauthAccessToken (clientId);
CREATE INDEX IF NOT EXISTS oauthAccessToken_sessionId_idx ON oauthAccessToken (sessionId);
CREATE INDEX IF NOT EXISTS oauthAccessToken_userId_idx ON oauthAccessToken (userId);
CREATE INDEX IF NOT EXISTS oauthAccessToken_authorizationCodeId_idx ON oauthAccessToken (authorizationCodeId);
CREATE INDEX IF NOT EXISTS oauthAccessToken_refreshId_idx ON oauthAccessToken (refreshId);
CREATE INDEX IF NOT EXISTS oauthConsent_clientId_idx ON oauthConsent (clientId);
CREATE INDEX IF NOT EXISTS oauthConsent_userId_idx ON oauthConsent (userId);
CREATE UNIQUE INDEX IF NOT EXISTS oauthClientResource_clientId_resourceId_uidx
    ON oauthClientResource (clientId, resourceId);
