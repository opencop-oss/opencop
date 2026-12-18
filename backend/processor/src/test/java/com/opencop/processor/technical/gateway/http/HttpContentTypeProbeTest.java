// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.http;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class HttpContentTypeProbeTest {

  @ParameterizedTest
  @ValueSource(
      strings = {"127.0.0.1", "169.254.169.254", "0.0.0.0", "224.0.0.1", "::1", "fe80::1", ""})
  void refusesLoopbackLinkLocalAnyLocalMulticastAndBlankHosts(String host) throws Exception {
    assertThat(HttpContentTypeProbe.isForbiddenTarget(host)).isTrue();
  }

  @Test
  void refusesANullHost() throws Exception {
    assertThat(HttpContentTypeProbe.isForbiddenTarget(null)).isTrue();
  }

  @ParameterizedTest
  @ValueSource(strings = {"93.184.216.34", "172.28.1.14", "10.0.0.5"})
  void allowsPublicAndPrivateSiteLocalAddresses(String host) throws Exception {
    assertThat(HttpContentTypeProbe.isForbiddenTarget(host)).isFalse();
  }

  @Test
  void neverConnectsToALoopbackServer() throws Exception {
    var hits = new AtomicInteger();
    var server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    server.createContext(
        "/",
        exchange -> {
          hits.incrementAndGet();
          exchange.getResponseHeaders().add("Content-Type", "video/mp2t");
          exchange.sendResponseHeaders(200, -1);
          exchange.close();
        });
    server.start();
    try {
      var uri = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/s");

      assertThat(new HttpContentTypeProbe(500).contentType(uri)).isEmpty();
      assertThat(hits).hasValue(0);
    } finally {
      server.stop(0);
    }
  }
}
