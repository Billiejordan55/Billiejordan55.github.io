-- Accounts. Made by `npm run schema` from the sign-in library, version 1.7.32.
create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null, "adultAt" date, "adultHow" text);

create table "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

create table "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");

-- What people save. `body` is encrypted (src/seal.js). `at` is only a time, kept readable so lists can be sorted.
create table doc (user_id text not null references user (id) on delete cascade, path text not null, list text not null, at real, size integer not null, body blob not null, primary key (user_id, path));
create index doc_list on doc (user_id, list, at);

-- One row per person: goes up with every change, and holds them to 50 MB and 20,000 documents.
create table shelf (user_id text not null primary key references user (id) on delete cascade, rev integer not null, bytes integer not null check (bytes <= 52428800), docs integer not null check (docs <= 20000));

-- Counters behind the daily and hourly limits.
create table tally (key text not null, slot integer not null, n integer not null, primary key (key, slot));
