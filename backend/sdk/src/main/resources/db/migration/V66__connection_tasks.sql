-- Integrations ask the Connect instance that runs a connection to do work for it, such as fetching
-- a file from the connection's upstream system: a connection task. A task waits here until that
-- instance claims it, and is deleted once it succeeds or runs out of attempts, so the table holds
-- only pending and running work. Errors go to the logs, not here.
--
-- Nothing here names a specific integration: the integration defines its task kinds and payloads.
-- A task names its connection together with the integration that dispatched it, as a record does:
-- only that integration's handlers run it, and a move to another integration deletes it before the
-- connection is bound to the new one.
CREATE TABLE profiles.connection_task (
    id              UUID        NOT NULL,
    source_id       UUID        NOT NULL,
    integration_id  UUID        NOT NULL,
    kind            TEXT        NOT NULL,
    dedupe_key      TEXT        NOT NULL,
    payload         JSONB       NOT NULL,
    state           TEXT        NOT NULL DEFAULT 'PENDING',
    attempts        INTEGER     NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL,
    claimed_by      TEXT,
    claimed_until   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_connection_task
        PRIMARY KEY (id),
    CONSTRAINT fk_connection_task_connection
        FOREIGN KEY (source_id, integration_id)
        REFERENCES profiles.data_source (id, integration_id)
        ON DELETE CASCADE,
    CONSTRAINT ck_connection_task_state
        CHECK (state IN ('PENDING', 'RUNNING')),
    CONSTRAINT ck_connection_task_payload
        CHECK (jsonb_typeof(payload) = 'object'),
    CONSTRAINT ck_connection_task_attempts
        CHECK (attempts >= 0),
    CONSTRAINT ck_connection_task_claim
        CHECK ((state = 'RUNNING') = (claimed_by IS NOT NULL AND claimed_until IS NOT NULL))
);

-- Dispatching the same work twice adds one task: a task is pending or running until its row goes.
CREATE UNIQUE INDEX uq_connection_task_dedupe
    ON profiles.connection_task (source_id, kind, dedupe_key);

-- The owning instance claims a connection's tasks that are due, of the kinds its integration's
-- handlers run; a task of another kind waits.
CREATE INDEX idx_connection_task_due
    ON profiles.connection_task (source_id, next_attempt_at);

COMMENT ON TABLE profiles.connection_task IS
    'Work an integration asked the Connect instance running a connection to do; deleted once done or given up.';
COMMENT ON COLUMN profiles.connection_task.attempts IS
    'Attempts claimed so far; a claim counts one. An attempt stopped before it finished, because its connection or instance stopped, is handed back uncounted; one an instance left claimed when it went down stays counted, so a task that brings its instance down still runs out of attempts.';
COMMENT ON COLUMN profiles.connection_task.claimed_by IS
    'The Connect instance running the task; another may claim it once claimed_until has passed.';
