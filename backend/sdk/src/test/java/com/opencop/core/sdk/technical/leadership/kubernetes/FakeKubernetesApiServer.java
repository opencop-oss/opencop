// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.fabric8.kubernetes.api.model.StatusBuilder;
import io.fabric8.kubernetes.client.utils.KubernetesSerialization;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Function;

/**
 * A small fake of the Kubernetes API over the JDK's {@link HttpServer}, so the real fabric8 JDK
 * client talks real loopback HTTP in tests.
 *
 * <p>fabric8's own mock server cannot run on this classpath: its constructor loads fabric8's legacy
 * {@code Serialization} helper, which needs the Jackson 2 YAML jar that {@code sdk} deliberately
 * excludes. This fixture therefore serializes only with {@link KubernetesSerialization}.
 *
 * <p>Each request is recorded, then answered from the one-shot queue for its method and path, else
 * from the {@code alwaysReply} responder, else with a Kubernetes 404 {@code Status}.
 */
public final class FakeKubernetesApiServer implements AutoCloseable {

  private static final KubernetesSerialization SERIALIZATION = new KubernetesSerialization();

  private final HttpServer server;
  private final ExecutorService executor;
  private final Object lock = new Object();
  private final Map<String, Deque<Response>> oneShot = new HashMap<>(); // guarded by lock
  private final Map<String, Function<RecordedRequest, Response>> responders =
      new HashMap<>(); // guarded by lock
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private final List<Throwable> handlerErrors = new CopyOnWriteArrayList<>();

  private FakeKubernetesApiServer(HttpServer server, ExecutorService executor) {
    this.server = server;
    this.executor = executor;
  }

  /** Starts a server on {@code 127.0.0.1} with an ephemeral port. */
  public static FakeKubernetesApiServer start() {
    try {
      var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      // A cached pool, so one slow request (an elector's renew) never blocks another.
      var executor =
          Executors.newCachedThreadPool(
              Thread.ofPlatform().name("fake-kubernetes-api-", 0).daemon(true).factory());
      var fake = new FakeKubernetesApiServer(server, executor);
      server.createContext("/", fake::handle);
      server.setExecutor(executor);
      server.start();
      return fake;
    } catch (IOException e) {
      throw new UncheckedIOException("Could not start the fake Kubernetes API server", e);
    }
  }

  /** Base URL, for example {@code http://127.0.0.1:54321/}. */
  public String url() {
    return "http://127.0.0.1:" + server.getAddress().getPort() + "/";
  }

  /** Scripts one reply; replies for the same method and path are served first in, first out. */
  public void reply(String method, String path, int status, Object body) {
    synchronized (lock) {
      oneShot
          .computeIfAbsent(key(method, path), _ -> new ArrayDeque<>())
          .addLast(new Response(status, body));
    }
  }

  /** Answers every request for this method and path that no one-shot reply covers. */
  public void alwaysReply(
      String method, String path, Function<RecordedRequest, Response> responder) {
    synchronized (lock) {
      responders.put(key(method, path), Objects.requireNonNull(responder, "responder"));
    }
  }

  /** Snapshot of the recorded requests in arrival order. */
  public List<RecordedRequest> requests() {
    return List.copyOf(requests);
  }

  public int requestCount() {
    return requests.size();
  }

  /** Exceptions thrown while building a response, in order; tests assert this is empty. */
  public List<Throwable> handlerErrors() {
    return List.copyOf(handlerErrors);
  }

  /** Builds a Kubernetes {@code Status} failure body with the given code. */
  public static Object failureStatus(int code, String reason, String message) {
    return new StatusBuilder()
        .withApiVersion("v1")
        .withKind("Status")
        .withStatus("Failure")
        .withCode(code)
        .withReason(reason)
        .withMessage(message)
        .build();
  }

  @Override
  public void close() {
    server.stop(0);
    executor.shutdownNow();
  }

  private void handle(HttpExchange exchange) throws IOException {
    try (exchange) {
      byte[] payload;
      int status;
      try {
        var request = capture(exchange);
        var response = respond(request);
        status = response.status();
        payload = serialize(response.body());
      } catch (RuntimeException | IOException e) {
        handlerErrors.add(e);
        status = 500;
        payload = serialize(failureStatus(500, "InternalError", e.toString()));
      }
      send(exchange, status, payload);
    }
  }

  private RecordedRequest capture(HttpExchange exchange) throws IOException {
    var headers = new LinkedHashMap<String, List<String>>();
    exchange.getRequestHeaders().forEach((name, values) -> headers.put(name, List.copyOf(values)));
    var body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
    var request =
        new RecordedRequest(
            exchange.getRequestMethod(), exchange.getRequestURI().getPath(), headers, body);
    requests.add(request);
    return request;
  }

  private Response respond(RecordedRequest request) {
    var key = key(request.method(), request.path());
    Function<RecordedRequest, Response> responder;
    synchronized (lock) {
      var queued = oneShot.get(key);
      if (queued != null && !queued.isEmpty()) {
        return queued.removeFirst();
      }
      responder = responders.get(key);
    }
    if (responder != null) {
      // Called outside the lock so a stateful responder may take its time or script more replies.
      return responder.apply(request);
    }
    return new Response(404, failureStatus(404, "NotFound", request.path() + " not found"));
  }

  private static byte[] serialize(Object body) {
    var text = body instanceof String string ? string : SERIALIZATION.asJson(body);
    return text.getBytes(StandardCharsets.UTF_8);
  }

  private static void send(HttpExchange exchange, int status, byte[] payload) {
    try {
      exchange.getResponseHeaders().set("Content-Type", "application/json");
      // The JDK server treats a length of 0 as chunked; -1 means no body.
      exchange.sendResponseHeaders(status, payload.length == 0 ? -1 : payload.length);
      if (payload.length > 0) {
        exchange.getResponseBody().write(payload);
      }
    } catch (IOException _) {
      // The client went away (for example a cancelled elector call); that is not a fixture bug.
    }
  }

  private static String key(String method, String path) {
    return method + " " + path;
  }

  /** One request as the server saw it; the path excludes any query string. */
  public record RecordedRequest(
      String method, String path, Map<String, List<String>> headers, String body) {

    public RecordedRequest {
      headers = Map.copyOf(headers);
    }

    /** First value of the header, matched case-insensitively. */
    public Optional<String> header(String name) {
      return headers.entrySet().stream()
          .filter(entry -> entry.getKey().equalsIgnoreCase(name))
          .flatMap(entry -> entry.getValue().stream())
          .findFirst();
    }
  }

  /** A scripted reply; a {@code String} body is sent as is, anything else as JSON. */
  public record Response(int status, Object body) {}
}
