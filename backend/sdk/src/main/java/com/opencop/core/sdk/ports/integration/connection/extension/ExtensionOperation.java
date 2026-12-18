// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.extension.AccessLevel;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionBody;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionMethod;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionPathTemplate;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionQueryParameter;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;

/**
 * One HTTP operation a connection extension declares, served under the extension on each connection
 * of its schema. An operation {@link #read reads} or {@link #manage manages} the connection, and
 * its handler is given the context that allows: one that reads is given a context whose type offers
 * no write.
 *
 * @param path the operation's path relative to its extension
 * @param query the query parameters the operation reads, as the API document publishes them; none
 *     unless declared {@link #withQuery}
 * @param <S> the effective settings type of the connection's schema
 * @param <B> the type of the request body's value
 * @param <R> the type of the response body's value
 */
public record ExtensionOperation<S, B, R>(
    ExtensionMethod method,
    ExtensionPathTemplate path,
    ExtensionBody<B> request,
    ExtensionResponse<R> response,
    ExtensionOperationHandler<S, B, R> handler,
    List<ExtensionQueryParameter> query) {

  /**
   * @throws IllegalArgumentException when the handler serves both an operation that reads and one
   *     that manages, whose access would be ambiguous, or when two query parameters share a name
   */
  public ExtensionOperation {
    Objects.requireNonNull(method, "method");
    Objects.requireNonNull(path, "path");
    Objects.requireNonNull(request, "request");
    Objects.requireNonNull(response, "response");
    Objects.requireNonNull(handler, "handler");
    query = List.copyOf(Objects.requireNonNull(query, "query"));
    if (handler instanceof ExtensionHandler<?, ?, ?>
        && handler instanceof ManagingExtensionHandler<?, ?, ?>) {
      throw new IllegalArgumentException(
          "A handler serves an operation that reads or one that manages, not both");
    }
    var names = new HashSet<String>();
    for (var parameter : query) {
      if (!names.add(parameter.name())) {
        throw new IllegalArgumentException(
            "An operation declares its query parameter " + parameter.name() + " once");
      }
    }
  }

  /**
   * An operation that only reads: anyone who can see the connection may invoke it.
   *
   * @param path the operation's path relative to its extension, such as {@code
   *     /subscriptions/{name}}
   * @throws IllegalArgumentException when the path is not a valid template
   */
  public static <S, B, R> ExtensionOperation<S, B, R> read(
      ExtensionMethod method,
      String path,
      ExtensionBody<B> request,
      ExtensionResponse<R> response,
      ExtensionHandler<S, B, R> handler) {
    return new ExtensionOperation<>(
        method, ExtensionPathTemplate.parse(path), request, response, handler, List.of());
  }

  /**
   * An operation only who administers the connection may invoke: one that changes something, here
   * or remotely, or reads what only they may have, such as a file holding credentials.
   *
   * @param path the operation's path relative to its extension, such as {@code
   *     /subscriptions/{name}}
   * @throws IllegalArgumentException when the path is not a valid template
   */
  public static <S, B, R> ExtensionOperation<S, B, R> manage(
      ExtensionMethod method,
      String path,
      ExtensionBody<B> request,
      ExtensionResponse<R> response,
      ManagingExtensionHandler<S, B, R> handler) {
    return new ExtensionOperation<>(
        method, ExtensionPathTemplate.parse(path), request, response, handler, List.of());
  }

  /**
   * The operation, publishing the query parameters it reads in place of any it declared.
   *
   * @throws IllegalArgumentException when two of them share a name
   */
  public ExtensionOperation<S, B, R> withQuery(ExtensionQueryParameter... parameters) {
    return new ExtensionOperation<>(method, path, request, response, handler, List.of(parameters));
  }

  /** What the caller must be allowed on the connection, which follows from its handler. */
  public AccessLevel access() {
    return switch (handler) {
      case ExtensionHandler<S, B, R> _ -> AccessLevel.READ;
      case ManagingExtensionHandler<S, B, R> _ -> AccessLevel.MANAGE;
    };
  }
}
