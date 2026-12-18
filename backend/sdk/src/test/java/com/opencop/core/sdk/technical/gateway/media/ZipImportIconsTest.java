// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.PreparedStatementCreator;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

/** Keeping icons costs the same few statements whatever their number. */
class ZipImportIconsTest {

  private static final IconOwner OWNER = new IconOwner.Source(UUID.randomUUID());
  private static final long UPLOAD_MILLIS = 50;

  private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
  private final TransactionTemplate transactions = mock(TransactionTemplate.class);
  private final MediaStore mediaStore = mock(MediaStore.class);
  private final ZipImportIcons icons =
      new ZipImportIcons(new JdbcKeptMediaFiles(jdbc), jdbc, transactions, mediaStore);

  @SuppressWarnings("unchecked")
  @ParameterizedTest
  @ValueSource(ints = {1, 25})
  void anyNumberOfNewIconsIsKeptInOneQueryAndThreeWrites(int count) {
    when(jdbc.query(any(PreparedStatementCreator.class), any(RowMapper.class)))
        .thenReturn(List.of());
    doAnswer(
            call -> {
              call.<Consumer<TransactionStatus>>getArgument(0).accept(null);
              return null;
            })
        .when(transactions)
        .executeWithoutResult(any());

    var keptNew = icons.keep(icons(count), OWNER);

    assertThat(keptNew).isEqualTo(count);
    verify(jdbc).query(any(PreparedStatementCreator.class), any(RowMapper.class));
    verify(jdbc, times(3)).update(any(PreparedStatementCreator.class));
  }

  /** One after another, an archive of many new icons held its whole batch for minutes. */
  @Test
  void newIconsAreUploadedSeveralAtATime() throws Exception {
    nothingKeptYet();
    var uploading = new AtomicInteger();
    var mostAtOnce = new AtomicInteger();
    doAnswer(
            call -> {
              mostAtOnce.accumulateAndGet(uploading.incrementAndGet(), Math::max);
              Thread.sleep(UPLOAD_MILLIS);
              uploading.decrementAndGet();
              return null;
            })
        .when(mediaStore)
        .upload(any(), any(), anyLong(), any(), any());

    icons.keep(icons(8), OWNER);

    verify(mediaStore, times(8)).upload(any(), any(), anyLong(), any(), any());
    assertThat(mostAtOnce.get()).isGreaterThan(1);
  }

  /** A try the media store failed part-way writes no row, and is tried again whole. */
  @Test
  void anUploadThatFailsFailsTheKeepAndWritesNoRow() throws Exception {
    nothingKeptYet();
    doThrow(new IllegalStateException("store down"))
        .when(mediaStore)
        .upload(any(), any(), anyLong(), any(), any());

    assertThatThrownBy(() -> icons.keep(icons(4), OWNER)).isInstanceOf(UncheckedIOException.class);
    verify(transactions, never()).executeWithoutResult(any());
    verify(jdbc, never()).update(any(PreparedStatementCreator.class));
  }

  @SuppressWarnings("unchecked")
  private void nothingKeptYet() {
    when(jdbc.query(any(PreparedStatementCreator.class), any(RowMapper.class)))
        .thenReturn(List.of());
  }

  private static List<BundledIcon> icons(int count) {
    return IntStream.range(0, count)
        .mapToObj(
            index ->
                new BundledIcon(
                    "icons/" + index + ".png",
                    UUID.randomUUID(),
                    "image/png",
                    new byte[] {(byte) index},
                    16,
                    16))
        .toList();
  }
}
