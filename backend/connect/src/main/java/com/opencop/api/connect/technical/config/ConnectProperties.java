// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.config;

import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import java.time.Duration;
import java.util.Objects;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Spring configuration properties for the Connect service.
 *
 * <p>Binds to application.yml section:
 *
 * <pre>
 * opencop:
 *   connect:
 *     socket:
 *       read-timeout-seconds: 60
 *       tcp-keepalive: true
 * </pre>
 *
 * <p>Instance identity is resolved at runtime via {@link
 * com.opencop.core.sdk.helper.InstanceIdentity#resolveInstanceId(String)}.
 */
@Component
@ConfigurationProperties(prefix = ConnectProperties.PREFIX)
public class ConnectProperties implements InitializingBean {

  public static final String PREFIX = "opencop.connect";

  private static final String TASKS_PREFIX = PREFIX + ".tasks";

  private Socket socket = new Socket();
  private Reconciliation reconciliation = new Reconciliation();
  private PeriodicDataSourceRestart periodicDataSourceRestart = new PeriodicDataSourceRestart();
  private Runtime runtime = new Runtime();
  private Behavior behavior = new Behavior();
  private Tasks tasks = new Tasks();
  private DesiredState desiredState = new DesiredState();
  private PostgresListener postgresListener = new PostgresListener();
  private RtspKlv rtspKlv = new RtspKlv();

  public Socket getSocket() {
    return socket;
  }

  public void setSocket(Socket socket) {
    this.socket = socket;
  }

  public Reconciliation getReconciliation() {
    return reconciliation;
  }

  public void setReconciliation(Reconciliation reconciliation) {
    this.reconciliation = reconciliation;
  }

  public PeriodicDataSourceRestart getPeriodicDataSourceRestart() {
    return periodicDataSourceRestart;
  }

  public void setPeriodicDataSourceRestart(PeriodicDataSourceRestart periodicDataSourceRestart) {
    this.periodicDataSourceRestart = periodicDataSourceRestart;
  }

  public Runtime getRuntime() {
    return runtime;
  }

  public void setRuntime(Runtime runtime) {
    this.runtime = runtime;
  }

  public Behavior getBehavior() {
    return behavior;
  }

  public void setBehavior(Behavior behavior) {
    this.behavior = behavior;
  }

  public Tasks getTasks() {
    return tasks;
  }

  public void setTasks(Tasks tasks) {
    this.tasks = tasks;
  }

  public DesiredState getDesiredState() {
    return desiredState;
  }

  public void setDesiredState(DesiredState desiredState) {
    this.desiredState = desiredState;
  }

  public PostgresListener getPostgresListener() {
    return postgresListener;
  }

  public void setPostgresListener(PostgresListener postgresListener) {
    this.postgresListener = postgresListener;
  }

  public RtspKlv getRtspKlv() {
    return rtspKlv;
  }

  public void setRtspKlv(RtspKlv rtspKlv) {
    this.rtspKlv = rtspKlv;
  }

  /**
   * Fails startup on a task property set to a value tasks cannot run with.
   *
   * @throws IllegalStateException naming the first such property and its value
   */
  @Override
  public void afterPropertiesSet() {
    Objects.requireNonNull(tasks, "tasks").validate();
  }

  public static class Reconciliation {
    private boolean enabled = true;
    private Duration interval = Duration.ofSeconds(10);
    private Duration initialDelay = Duration.ZERO;
    private Duration recoveryMinInterval = Duration.ofSeconds(180);

    public boolean isEnabled() {
      return enabled;
    }

    public void setEnabled(boolean enabled) {
      this.enabled = enabled;
    }

    public Duration getInterval() {
      return interval;
    }

    public void setInterval(Duration interval) {
      this.interval = interval;
    }

    public Duration getInitialDelay() {
      return initialDelay;
    }

    public void setInitialDelay(Duration initialDelay) {
      this.initialDelay = initialDelay;
    }

    public Duration getRecoveryMinInterval() {
      return recoveryMinInterval;
    }

    public void setRecoveryMinInterval(Duration recoveryMinInterval) {
      this.recoveryMinInterval = recoveryMinInterval;
    }
  }

  public static class PeriodicDataSourceRestart {
    private boolean enabled = true;
    private Duration interval = Duration.ofHours(12);
    private Duration initialDelay = Duration.ofHours(12);

    public boolean isEnabled() {
      return enabled;
    }

    public void setEnabled(boolean enabled) {
      this.enabled = enabled;
    }

    public Duration getInterval() {
      return interval;
    }

    public void setInterval(Duration interval) {
      this.interval = interval;
    }

    public Duration getInitialDelay() {
      return initialDelay;
    }

    public void setInitialDelay(Duration initialDelay) {
      this.initialDelay = initialDelay;
    }
  }

  public static class Runtime {
    private Duration statusTtl = Duration.ofSeconds(90);

    public Duration getStatusTtl() {
      return statusTtl;
    }

    public void setStatusTtl(Duration statusTtl) {
      this.statusTtl = statusTtl;
    }
  }

  /** How integration behavior runs on connections. */
  public static class Behavior {
    private Duration actionTimeout = Duration.ofSeconds(30);
    private Duration actionTimeoutMax = Duration.ofMinutes(5);

    /**
     * How long one attempt of an on-connect action that declares no time limit may run before it is
     * abandoned.
     */
    public Duration getActionTimeout() {
      return actionTimeout;
    }

    public void setActionTimeout(Duration actionTimeout) {
      this.actionTimeout = actionTimeout;
    }

    /** The longest any on-connect action attempt may run, whatever time limit it declares. */
    public Duration getActionTimeoutMax() {
      return actionTimeoutMax;
    }

    public void setActionTimeoutMax(Duration actionTimeoutMax) {
      this.actionTimeoutMax = actionTimeoutMax;
    }
  }

  /** How this instance runs the connection tasks of the connections it runs. */
  public static class Tasks {
    /** What settling a task and scheduling its threads take, beyond its calls' stop graces. */
    private static final Duration CLAIM_MARGIN_ALLOWANCE = Duration.ofSeconds(5);

    /**
     * The shortest claim margin: a timed-out last attempt and its give-up are each waited for a
     * grace past their time limits, and the claim must outlast both.
     */
    private static final Duration MIN_CLAIM_MARGIN =
        CapabilityInvocation.GRACE.multipliedBy(2).plus(CLAIM_MARGIN_ALLOWANCE);

    private Duration sweepInterval = Duration.ofSeconds(30);
    private Duration timeLimit = Duration.ofMinutes(15);
    private int maxAttempts = 5;
    private Duration backoffBase = Duration.ofSeconds(30);
    private Duration backoffMax = Duration.ofMinutes(10);
    private int perConnection = 2;
    private int perInstance = 16;
    private Duration claimMargin = Duration.ofMinutes(1);
    private Duration sendTimeout = Duration.ofSeconds(30);

    /**
     * Refuses the values tasks cannot run with: a duration that is not positive, a backoff-max
     * below backoff-base, a count below 1, a claim margin shorter than {@link #MIN_CLAIM_MARGIN}. A
     * shorter claim margin would end a claim while its attempt or give-up still stops, and another
     * claim would run the task again.
     */
    private void validate() {
      requirePositive("sweep-interval", sweepInterval);
      requirePositive("time-limit", timeLimit);
      requirePositive("backoff-base", backoffBase);
      requirePositive("backoff-max", backoffMax);
      requirePositive("claim-margin", claimMargin);
      requirePositive("send-timeout", sendTimeout);
      if (claimMargin.compareTo(MIN_CLAIM_MARGIN) < 0) {
        throw new IllegalStateException(
            TASKS_PREFIX
                + ".claim-margin must be at least "
                + MIN_CLAIM_MARGIN
                + ", for a last attempt and its give-up to stop past their time limits: "
                + claimMargin);
      }
      if (backoffMax.compareTo(backoffBase) < 0) {
        throw new IllegalStateException(
            TASKS_PREFIX
                + ".backoff-max must not be less than backoff-base ("
                + backoffBase
                + "): "
                + backoffMax);
      }
      requireAtLeastOne("max-attempts", maxAttempts);
      requireAtLeastOne("per-connection", perConnection);
      requireAtLeastOne("per-instance", perInstance);
    }

    private static void requirePositive(String property, Duration value) {
      if (value == null || !value.isPositive()) {
        throw new IllegalStateException(
            TASKS_PREFIX + "." + property + " must be positive: " + value);
      }
    }

    private static void requireAtLeastOne(String property, int value) {
      if (value < 1) {
        throw new IllegalStateException(
            TASKS_PREFIX + "." + property + " must be at least 1: " + value);
      }
    }

    public Duration getSweepInterval() {
      return sweepInterval;
    }

    public void setSweepInterval(Duration sweepInterval) {
      this.sweepInterval = sweepInterval;
    }

    public Duration getTimeLimit() {
      return timeLimit;
    }

    public void setTimeLimit(Duration timeLimit) {
      this.timeLimit = timeLimit;
    }

    public int getMaxAttempts() {
      return maxAttempts;
    }

    public void setMaxAttempts(int maxAttempts) {
      this.maxAttempts = maxAttempts;
    }

    public Duration getBackoffBase() {
      return backoffBase;
    }

    public void setBackoffBase(Duration backoffBase) {
      this.backoffBase = backoffBase;
    }

    public Duration getBackoffMax() {
      return backoffMax;
    }

    public void setBackoffMax(Duration backoffMax) {
      this.backoffMax = backoffMax;
    }

    public int getPerConnection() {
      return perConnection;
    }

    public void setPerConnection(int perConnection) {
      this.perConnection = perConnection;
    }

    public int getPerInstance() {
      return perInstance;
    }

    public void setPerInstance(int perInstance) {
      this.perInstance = perInstance;
    }

    public Duration getClaimMargin() {
      return claimMargin;
    }

    public void setClaimMargin(Duration claimMargin) {
      this.claimMargin = claimMargin;
    }

    public Duration getSendTimeout() {
      return sendTimeout;
    }

    public void setSendTimeout(Duration sendTimeout) {
      this.sendTimeout = sendTimeout;
    }
  }

  public static class DesiredState {
    private boolean stopOnUnavailable = false;
    private Duration unavailableGrace = Duration.ofSeconds(60);

    public boolean isStopOnUnavailable() {
      return stopOnUnavailable;
    }

    public void setStopOnUnavailable(boolean stopOnUnavailable) {
      this.stopOnUnavailable = stopOnUnavailable;
    }

    public Duration getUnavailableGrace() {
      return unavailableGrace;
    }

    public void setUnavailableGrace(Duration unavailableGrace) {
      this.unavailableGrace = unavailableGrace;
    }
  }

  public static class PostgresListener {
    private DataSource dataSource = new DataSource();
    private Shutdown shutdown = new Shutdown();

    public DataSource getDataSource() {
      return dataSource;
    }

    public void setDataSource(DataSource dataSource) {
      this.dataSource = dataSource;
    }

    public Shutdown getShutdown() {
      return shutdown;
    }

    public void setShutdown(Shutdown shutdown) {
      this.shutdown = shutdown;
    }

    public static class DataSource {
      private int maximumPoolSize = 1;
      private int minimumIdle = 1;
      private Duration connectionTimeout = Duration.ofSeconds(10);
      private String poolName = "opencop-connect-postgres-listener";

      public int getMaximumPoolSize() {
        return maximumPoolSize;
      }

      public void setMaximumPoolSize(int maximumPoolSize) {
        this.maximumPoolSize = maximumPoolSize;
      }

      public int getMinimumIdle() {
        return minimumIdle;
      }

      public void setMinimumIdle(int minimumIdle) {
        this.minimumIdle = minimumIdle;
      }

      public Duration getConnectionTimeout() {
        return connectionTimeout;
      }

      public void setConnectionTimeout(Duration connectionTimeout) {
        this.connectionTimeout = connectionTimeout;
      }

      public String getPoolName() {
        return poolName;
      }

      public void setPoolName(String poolName) {
        this.poolName = poolName;
      }
    }

    public static class Shutdown {
      private Duration joinTimeout = Duration.ofSeconds(5);

      public Duration getJoinTimeout() {
        return joinTimeout;
      }

      public void setJoinTimeout(Duration joinTimeout) {
        this.joinTimeout = joinTimeout;
      }
    }
  }

  public static class RtspKlv {
    private Duration connectTimeout = RtspConnectorDefaults.DEFAULT_CONNECT_TIMEOUT;
    private Duration readTimeout = RtspConnectorDefaults.DEFAULT_READ_TIMEOUT;
    private boolean preferTcp = RtspConnectorDefaults.DEFAULT_PREFER_TCP;

    /**
     * Maximum time to wait for the first complete KLV metadata unit after an RTSP session opens.
     *
     * <p>This is a Connect policy guardrail, not a per-connection user setting. If the stream does
     * not produce KLV within this window, Connect marks it INCOMPATIBLE instead of retrying
     * indefinitely.
     */
    private Duration firstMetadataTimeout = Duration.ofSeconds(120);

    public Duration getConnectTimeout() {
      return connectTimeout;
    }

    public void setConnectTimeout(Duration connectTimeout) {
      this.connectTimeout = connectTimeout;
    }

    public Duration getReadTimeout() {
      return readTimeout;
    }

    public void setReadTimeout(Duration readTimeout) {
      this.readTimeout = readTimeout;
    }

    public boolean isPreferTcp() {
      return preferTcp;
    }

    public void setPreferTcp(boolean preferTcp) {
      this.preferTcp = preferTcp;
    }

    public Duration getFirstMetadataTimeout() {
      return firstMetadataTimeout;
    }

    public void setFirstMetadataTimeout(Duration firstMetadataTimeout) {
      this.firstMetadataTimeout = firstMetadataTimeout;
    }

    public RtspConnectorDefaults connectorDefaults() {
      return new RtspConnectorDefaults(connectTimeout, readTimeout, preferTcp);
    }
  }

  /**
   * Socket configuration for TCP connections to TAK servers.
   *
   * <p>These defaults apply to all connections unless overridden per-connection.
   */
  public static class Socket {
    /**
     * Read timeout in seconds. When no data is received within this period, a
     * SocketTimeoutException is thrown but the socket remains valid - the read loop continues. This
     * prevents connections from appearing "stuck" when the TAK server is quiet or the host machine
     * sleeps.
     *
     * <p>Receive-idle behaviors (such as an integration's ping or idle reconnect) check idle time
     * on this tick, so keep it at or below their idle thresholds.
     *
     * <p>Set to 0 to disable (infinite timeout - not recommended for low-activity connections).
     * Default: 10 seconds (lowered from 60 to support receive-idle granularity).
     */
    private int readTimeoutSeconds = 10;

    /**
     * Enable TCP keepalive to detect dead connections at the OS level. Recommended to leave
     * enabled. Default: true.
     */
    private boolean tcpKeepalive = true;

    /**
     * Maximum message size in bytes. Messages exceeding this size will be dropped. Applies to both
     * delimiter-framed and length-prefixed protocols.
     *
     * <p>Default: 1_048_576 (1 MB).
     */
    private int maxMessageSizeBytes = 1_024 * 1_024;

    public int getReadTimeoutSeconds() {
      return readTimeoutSeconds;
    }

    public void setReadTimeoutSeconds(int readTimeoutSeconds) {
      this.readTimeoutSeconds = readTimeoutSeconds;
    }

    public boolean isTcpKeepalive() {
      return tcpKeepalive;
    }

    public void setTcpKeepalive(boolean tcpKeepalive) {
      this.tcpKeepalive = tcpKeepalive;
    }

    public int getMaxMessageSizeBytes() {
      return maxMessageSizeBytes;
    }

    public void setMaxMessageSizeBytes(int maxMessageSizeBytes) {
      this.maxMessageSizeBytes = maxMessageSizeBytes;
    }

    /** Get read timeout in milliseconds (for socket.setSoTimeout). */
    public int getReadTimeoutMs() {
      return readTimeoutSeconds * 1000;
    }
  }
}
