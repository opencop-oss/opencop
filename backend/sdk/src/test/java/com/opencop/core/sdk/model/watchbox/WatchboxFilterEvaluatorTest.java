// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.watchbox;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class WatchboxFilterEvaluatorTest {

  private final ObjectMapper objectMapper = new ObjectMapper();

  @Test
  void substringInMatchesHostileSymbolGoldenVector() {
    WatchboxFilterMatch result =
        WatchboxFilterEvaluator.evaluate(
            hostileSymbolFilter(), featureWithSymbol("shgp-----------"));

    assertThat(result.matches()).isTrue();
    assertThat(result.predicateResults())
        .containsExactly(
            new WatchboxFilterPredicateResult(
                0,
                "properties.opencop.element.symbol",
                WatchboxFilterOperation.SUBSTRING_IN,
                false,
                true));
  }

  @Test
  void substringInRejectsFriendlySymbolGoldenVector() {
    WatchboxFilterMatch result =
        WatchboxFilterEvaluator.evaluate(
            hostileSymbolFilter(), featureWithSymbol("sfgp-----------"));

    assertThat(result.matches()).isFalse();
    assertThat(result.predicateResults()).singleElement().extracting("matched").isEqualTo(false);
  }

  @Test
  void substringInDoesNotMatchAMediaIcon() {
    WatchboxFilterMatch result =
        WatchboxFilterEvaluator.evaluate(hostileSymbolFilter(), mediaIconFeature("shgp/icon.png"));

    assertThat(result.matches()).isFalse();
    assertThat(result.predicateResults()).singleElement().extracting("matched").isEqualTo(false);
  }

  @Test
  void existsUsesLiteralPresenceSemanticsAndNegateFlipsResult() {
    assertThat(
            evaluate(exists("properties.opencop.missing"), featureWithDisplayName("Alpha"))
                .matches())
        .isFalse();
    assertThat(
            evaluate(exists("properties.opencop.displayName"), featureWithDisplayName(null))
                .matches())
        .isFalse();
    assertThat(
            evaluate(exists("properties.opencop.displayName"), featureWithDisplayName(""))
                .matches())
        .isTrue();
    assertThat(
            evaluate(exists("properties.opencop.displayName"), featureWithDisplayName("Alpha"))
                .matches())
        .isTrue();

    WatchboxFilterPredicate negated =
        new WatchboxFilterPredicate(
            "properties.opencop.displayName",
            WatchboxFilterOperation.EXISTS,
            List.of(),
            true,
            null,
            null,
            false);

    assertThat(evaluate(negated, featureWithDisplayName("Alpha")).matches()).isFalse();
    assertThat(evaluate(negated, featureWithDisplayName(null)).matches()).isTrue();
  }

  @Test
  void caseInsensitiveAppliesToSubstringInComparisons() {
    WatchboxFilterPredicate caseSensitive =
        new WatchboxFilterPredicate(
            "properties.opencop.element.symbol",
            WatchboxFilterOperation.SUBSTRING_IN,
            List.of("H"),
            false,
            1,
            1,
            false);
    WatchboxFilterPredicate caseInsensitive =
        new WatchboxFilterPredicate(
            "properties.opencop.element.symbol",
            WatchboxFilterOperation.SUBSTRING_IN,
            List.of("H"),
            false,
            1,
            1,
            true);

    assertThat(evaluate(caseSensitive, featureWithSymbol("shgp-----------")).matches()).isFalse();
    assertThat(evaluate(caseInsensitive, featureWithSymbol("shgp-----------")).matches()).isTrue();
  }

  @Test
  void combineAllAndAnyUsePredicateResults() {
    WatchboxFilterPredicate matching =
        new WatchboxFilterPredicate(
            "properties.opencop.element.symbol",
            WatchboxFilterOperation.SUBSTRING_IN,
            List.of("h"),
            false,
            1,
            1,
            false);
    WatchboxFilterPredicate notMatching =
        new WatchboxFilterPredicate(
            "properties.opencop.displayName", WatchboxFilterOperation.EQUALS, List.of("Bravo"));
    JsonNode feature = featureWithSymbolAndDisplayName("shgp-----------", "Alpha");

    assertThat(
            WatchboxFilterEvaluator.evaluate(
                    new WatchboxFilter(WatchboxCombine.ALL, List.of(matching, notMatching)),
                    feature)
                .matches())
        .isFalse();
    assertThat(
            WatchboxFilterEvaluator.evaluate(
                    new WatchboxFilter(WatchboxCombine.ANY, List.of(matching, notMatching)),
                    feature)
                .matches())
        .isTrue();
  }

  @Test
  void substringInOutOfRangeDoesNotThrowAndDoesNotMatch() {
    WatchboxFilterPredicate predicate =
        new WatchboxFilterPredicate(
            "properties.opencop.element.symbol",
            WatchboxFilterOperation.SUBSTRING_IN,
            List.of("h"),
            false,
            100,
            1,
            false);

    assertThat(evaluate(predicate, featureWithSymbol("shgp-----------")).matches()).isFalse();
  }

  @Test
  void substringInZeroLengthDoesNotThrowAndDoesNotMatch() {
    WatchboxFilterPredicate predicate =
        new WatchboxFilterPredicate(
            "properties.opencop.element.symbol",
            WatchboxFilterOperation.SUBSTRING_IN,
            List.of(""),
            false,
            0,
            0,
            false);

    assertThat(evaluate(predicate, featureWithSymbol("shgp-----------")).matches()).isFalse();
  }

  @Test
  void matchesMaskComparesOnlyFixedPositions() {
    WatchboxFilterPredicate infantry = mask(false, false, "???610????1211??????");

    assertThat(evaluate(infantry, featureWithSymbol("10061000001211040000")).matches()).isTrue();
    assertThat(evaluate(infantry, featureWithSymbol("10031000001211040000")).matches()).isFalse();
    assertThat(evaluate(infantry, featureWithSymbol("SHGPUCI--------")).matches()).isFalse();
  }

  @Test
  void matchesMaskTreatsTrailingWildcardsAsOptional() {
    WatchboxFilterPredicate infantry = mask(false, false, "???610????1211??????");

    // A 30-digit SIDC carries the 20-digit code first.
    assertThat(evaluate(infantry, featureWithSymbol("100610000012110400000000000840")).matches())
        .isTrue();
    // Shorter than 20 but still past the last fixed character.
    assertThat(evaluate(infantry, featureWithSymbol("10061000001211")).matches()).isTrue();
    // Cut short before the last fixed character.
    assertThat(evaluate(infantry, featureWithSymbol("1006100000121")).matches()).isFalse();
  }

  @Test
  void matchesMaskOrsMasksOfDifferentLengths() {
    WatchboxFilterPredicate infantry =
        mask(false, false, "???610????1211??????", "?H?????????????", "S?G?UCI????????");

    assertThat(evaluate(infantry, featureWithSymbol("10061000001211000000")).matches()).isTrue();
    assertThat(evaluate(infantry, featureWithSymbol("SFGPUCI--------")).matches()).isTrue();
    assertThat(evaluate(infantry, featureWithSymbol("SFGPUCR--------")).matches()).isFalse();
  }

  @Test
  void matchesMaskHonoursNegateAndCaseInsensitive() {
    assertThat(
            evaluate(mask(true, false, "S?G?UCI????????"), featureWithSymbol("SFGPUCI--------"))
                .matches())
        .isFalse();
    assertThat(
            evaluate(mask(false, true, "s?g?uci????????"), featureWithSymbol("SFGPUCI--------"))
                .matches())
        .isTrue();
    assertThat(
            evaluate(mask(false, false, "s?g?uci????????"), featureWithSymbol("SFGPUCI--------"))
                .matches())
        .isFalse();
  }

  @Test
  void matchesMaskDoesNotMatchAMissingOrNonStringSymbol() {
    WatchboxFilterPredicate hostile = mask(false, false, "???6");

    assertThat(evaluate(hostile, mediaIconFeature("icon")).matches()).isFalse();
    assertThat(evaluate(hostile, featureWithRawSymbol("10061000")).matches()).isFalse();
    assertThat(evaluate(hostile, featureWithRawSymbol("null")).matches()).isFalse();
  }

  @Test
  void matchesMaskReadsAFixedLastCharacter() {
    // Every other mask here ends in `?`; this one pins the loop's end on a fixed character.
    WatchboxFilterPredicate pen = mask(false, false, "P?N");

    assertThat(evaluate(pen, featureWithSymbol("PEN")).matches()).isTrue();
    assertThat(evaluate(pen, featureWithSymbol("PET")).matches()).isFalse();
    assertThat(evaluate(pen, featureWithSymbol("PE")).matches()).isFalse();
  }

  @Test
  void matchesMaskIgnoresCaseOfAsciiWhenAsked() {
    // The guaranteed case: ASCII mask, ASCII input, the same result as the web client.
    assertThat(evaluate(mask(false, true, "?X"), featureWithSymbol("ix")).matches()).isTrue();
    assertThat(evaluate(mask(false, false, "?X"), featureWithSymbol("ix")).matches()).isFalse();
  }

  @Test
  void emptyPredicateListMatchesEverything() {
    assertThat(
            WatchboxFilterEvaluator.evaluate(
                    new WatchboxFilter(WatchboxCombine.ANY, List.of()),
                    featureWithSymbol("sfgp-----------"))
                .matches())
        .isTrue();
  }

  private WatchboxFilter hostileSymbolFilter() {
    return new WatchboxFilter(
        WatchboxCombine.ALL,
        List.of(
            new WatchboxFilterPredicate(
                "properties.opencop.element.symbol",
                WatchboxFilterOperation.SUBSTRING_IN,
                List.of("h"),
                false,
                1,
                1,
                false)));
  }

  private WatchboxFilterMatch evaluate(WatchboxFilterPredicate predicate, JsonNode feature) {
    return WatchboxFilterEvaluator.evaluate(
        new WatchboxFilter(WatchboxCombine.ALL, List.of(predicate)), feature);
  }

  private WatchboxFilterPredicate mask(boolean negate, boolean caseInsensitive, String... masks) {
    return new WatchboxFilterPredicate(
        "properties.opencop.element.symbol",
        WatchboxFilterOperation.MATCHES_MASK,
        List.of(masks),
        negate,
        null,
        null,
        caseInsensitive);
  }

  private WatchboxFilterPredicate exists(String path) {
    return new WatchboxFilterPredicate(path, WatchboxFilterOperation.EXISTS, List.of());
  }

  private JsonNode featureWithSymbol(String symbol) {
    return featureWithSymbolAndDisplayName(symbol, "Track");
  }

  private JsonNode featureWithDisplayName(String displayName) {
    return featureWithSymbolAndDisplayName("shgp-----------", displayName);
  }

  private JsonNode featureWithSymbolAndDisplayName(String symbol, String displayName) {
    return readTree(
        """
        {
          "type": "Feature",
          "properties": {
            "opencop": {
              "displayName": %s,
              "element": {
                "type": "symbol",
                "symbol": "%s"
              }
            }
          },
          "geometry": {
            "type": "Point",
            "coordinates": [-100.0, 40.0]
          }
        }
        """
            .formatted(displayName == null ? "null" : "\"" + displayName + "\"", symbol));
  }

  /** A feature whose symbol is the given JSON value, unquoted: a number or {@code null}. */
  private JsonNode featureWithRawSymbol(String symbolJson) {
    return readTree(
        """
        {
          "type": "Feature",
          "properties": {
            "opencop": {
              "displayName": "Track",
              "element": {
                "type": "symbol",
                "symbol": %s
              }
            }
          },
          "geometry": {
            "type": "Point",
            "coordinates": [-100.0, 40.0]
          }
        }
        """
            .formatted(symbolJson));
  }

  private JsonNode mediaIconFeature(String href) {
    return readTree(
        """
        {
          "type": "Feature",
          "properties": {
            "opencop": {
              "displayName": "Icon",
              "element": {
                "type": "media-icon",
                "href": "%s"
              }
            }
          },
          "geometry": {
            "type": "Point",
            "coordinates": [-100.0, 40.0]
          }
        }
        """
            .formatted(href));
  }

  private JsonNode readTree(String json) {
    try {
      return objectMapper.readTree(json);
    } catch (Exception e) {
      throw new AssertionError(e);
    }
  }
}
