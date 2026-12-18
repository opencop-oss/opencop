// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class AutoAttachableUrlTest {

  @ParameterizedTest
  @ValueSource(
      strings = {
        "https://172.28.1.14/stream/37921dfe12a768ac17f54bf5620e074f",
        "https://cam.example.com/feed.ts?token=abc",
        "https://cdn.example.com/live.m3u8#t=0",
        "rtsp://camera.local/stream",
        "rtsps://camera.local:322/stream",
        "srt://relay.example.com:9000",
        "srt://relay.example.com:9000?streamid=compass",
        "srt://relay.example.com:9000?latency=200&streamid=cam-1_a.b~c",
        "srt://[::1]:9000",
        "srt://relay.example.com:1",
        "srt://relay.example.com:65535"
      })
  void attachesUrlsTheBrowserOrConverterCanUse(String url) {
    assertThat(AutoAttachableUrl.parse(url)).contains(URI.create(url));
  }

  @ParameterizedTest
  @NullAndEmptySource
  @ValueSource(
      strings = {
        "  ",
        "not a url",
        "http://cam.example.com/stream",
        "ftp://cam.example.com/file",
        "https:///no-host",
        "https://user:pw@cam.example.com/stream",
        "rtsp://user:pw@camera.local/stream",
        "rtsp://camera.local/stream?token=1",
        "rtsp://camera.local/stream#frag",
        "srt://relay.example.com",
        "srt://relay.example.com:0",
        "srt://relay.example.com:65536",
        "srt://relay.example.com:9000#frag",
        "srt://user:pw@relay.example.com:9000",
        "srt://relay.example.com:9000?",
        "srt://relay.example.com:9000?passphrase=supersecretpassphrase",
        "srt://relay.example.com:9000?mode=listener",
        "srt://relay.example.com:9000?streamid=a&pbkeylen=32",
        "srt://relay.example.com:9000?StreamID=a",
        "srt://relay.example.com:9000?streamid=a%26b",
        "srt://relay.example.com:9000?streamid=",
        "srt://relay.example.com:9000?streamid",
        "srt://relay.example.com:9000?streamid=a&",
        "srt://relay.example.com:9000?streamid=a&streamid=b",
        "srt://relay.example.com:9000?latency=fast",
        "srt://relay.example.com:9000?latency=1234567",
        "srt://relay.example.com:9000?latency=٣٠٠"
      })
  void skipsUrlsThatCannotPlay(String url) {
    assertThat(AutoAttachableUrl.parse(url)).isEmpty();
  }

  @Test
  void skipsOverLongUrls() {
    assertThat(AutoAttachableUrl.parse("https://cam.example.com/" + "a".repeat(2100))).isEmpty();
  }

  @Test
  void storesTheSchemeInLowercase() {
    assertThat(AutoAttachableUrl.parse("SRT://relay.example.com:9000?streamid=Cam"))
        .contains(URI.create("srt://relay.example.com:9000?streamid=Cam"));
    assertThat(AutoAttachableUrl.parse("RTSP://camera.local/Stream"))
        .contains(URI.create("rtsp://camera.local/Stream"));
    assertThat(AutoAttachableUrl.parse("HTTPS://cam.example.com/x"))
        .contains(URI.create("https://cam.example.com/x"));
  }
}
