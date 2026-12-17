DROP TABLE IF EXISTS oauthClientAssertion;
DROP TABLE IF EXISTS oauthAccessToken;
DROP TABLE IF EXISTS oauthRefreshToken;
DROP TABLE IF EXISTS oauthConsent;
DROP TABLE IF EXISTS oauthClientResource;
DROP TABLE IF EXISTS jwks;
DROP TABLE IF EXISTS oauthResource;
DROP TABLE IF EXISTS oauthClient;

CREATE TABLE oauthClient (
    id TEXT NOT NULL PRIMARY KEY,
    clientId TEXT NOT NULL UNIQUE,
    clientSecret TEXT,
    clientDiscoveryId TEXT,
    disabled INTEGER,
    skipConsent INTEGER,
    enableEndSession INTEGER,
    subjectType TEXT,
    scopes TEXT,
    clientCredentialsScopes TEXT,
    userId TEXT REFERENCES user(id) ON DELETE CASCADE,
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
    metadata TEXT
);

CREATE TABLE oauthResource (
    id TEXT NOT NULL PRIMARY KEY,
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

CREATE TABLE oauthClientResource (
    id TEXT NOT NULL PRIMARY KEY,
    clientId TEXT NOT NULL REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    resourceId TEXT NOT NULL REFERENCES oauthResource(identifier) ON DELETE CASCADE,
    metadata TEXT,
    createdAt INTEGER
);

CREATE TABLE oauthRefreshToken (
    id TEXT NOT NULL PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    clientId TEXT NOT NULL REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    sessionId TEXT REFERENCES session(id) ON DELETE SET NULL,
    userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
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
    scopes TEXT NOT NULL
);

CREATE TABLE oauthAccessToken (
    id TEXT NOT NULL PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    clientId TEXT NOT NULL REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    sessionId TEXT REFERENCES session(id) ON DELETE SET NULL,
    userId TEXT REFERENCES user(id) ON DELETE CASCADE,
    referenceId TEXT,
    authorizationCodeId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    refreshId TEXT REFERENCES oauthRefreshToken(id) ON DELETE CASCADE,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    revoked INTEGER,
    confirmation TEXT,
    scopes TEXT NOT NULL
);

CREATE TABLE oauthConsent (
    id TEXT NOT NULL PRIMARY KEY,
    clientId TEXT NOT NULL REFERENCES oauthClient(clientId) ON DELETE CASCADE,
    userId TEXT REFERENCES user(id) ON DELETE CASCADE,
    referenceId TEXT,
    resources TEXT,
    requestedUserInfoClaims TEXT,
    scopes TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
);

CREATE TABLE oauthClientAssertion (
    id TEXT NOT NULL PRIMARY KEY,
    expiresAt INTEGER NOT NULL
);

CREATE TABLE jwks (
    id TEXT NOT NULL PRIMARY KEY,
    publicKey TEXT NOT NULL,
    privateKey TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER,
    alg TEXT,
    crv TEXT
);

CREATE INDEX oauthClient_userId_idx ON oauthClient(userId);
CREATE INDEX oauthClientResource_clientId_idx ON oauthClientResource(clientId);
CREATE INDEX oauthClientResource_resourceId_idx ON oauthClientResource(resourceId);
CREATE INDEX oauthRefreshToken_clientId_idx ON oauthRefreshToken(clientId);
CREATE INDEX oauthRefreshToken_sessionId_idx ON oauthRefreshToken(sessionId);
CREATE INDEX oauthRefreshToken_userId_idx ON oauthRefreshToken(userId);
CREATE INDEX oauthRefreshToken_authorizationCodeId_idx ON oauthRefreshToken(authorizationCodeId);
CREATE INDEX oauthAccessToken_clientId_idx ON oauthAccessToken(clientId);
CREATE INDEX oauthAccessToken_sessionId_idx ON oauthAccessToken(sessionId);
CREATE INDEX oauthAccessToken_userId_idx ON oauthAccessToken(userId);
CREATE INDEX oauthAccessToken_authorizationCodeId_idx ON oauthAccessToken(authorizationCodeId);
CREATE INDEX oauthAccessToken_refreshId_idx ON oauthAccessToken(refreshId);
CREATE INDEX oauthConsent_clientId_idx ON oauthConsent(clientId);
CREATE INDEX oauthConsent_userId_idx ON oauthConsent(userId);
CREATE UNIQUE INDEX oauthClientResource_clientId_resourceId_uidx
    ON oauthClientResource(clientId, resourceId);
