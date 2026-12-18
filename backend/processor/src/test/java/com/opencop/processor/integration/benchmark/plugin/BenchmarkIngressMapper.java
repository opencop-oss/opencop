// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark.plugin;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedMappingResult;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.PayloadIngressMapper;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.Timestampz;
import com.opencop.core.sdk.technical.model.opencop.elements.ElementTypes;
import com.opencop.core.sdk.technical.model.opencop.elements.PointElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.Point;

/**
 * Maps one-line text commands, cheap to parse, so the benchmark times the host's pipeline rather
 * than a payload format:
 *
 * <ul>
 *   <li>{@code object OBJECT LATITUDE LONGITUDE TIME_MS} reports a point object, live for ten
 *       minutes from its time;
 *   <li>{@code join OBJECT GROUP} and {@code leave OBJECT GROUP} report a Group Change;
 *   <li>{@code retire GROUP} reports a group gone upstream.
 * </ul>
 */
public final class BenchmarkIngressMapper implements PayloadIngressMapper<Feature> {

  public static final UUID ID = UUID.fromString("00000000-0000-4000-8000-00000000be11");
  public static final int VERSION = 1;
  public static final String OBJECT = "object";
  public static final String JOIN = "join";
  public static final String LEAVE = "leave";
  public static final String RETIRE = "retire";

  private static final String NAME = "BENCHMARK";
  private static final String SEPARATOR = " ";
  private static final Duration LIVE_FOR = Duration.ofMinutes(10);
  private static final String KIND = "track";

  @Override
  public UUID id() {
    return ID;
  }

  @Override
  public String name() {
    return NAME;
  }

  @Override
  public String description() {
    return "Benchmark text commands";
  }

  @Override
  public int version() {
    return VERSION;
  }

  @Override
  public List<Feature> map(UUID id, MappingProperties properties, byte[] input) {
    return mapResult(id, properties, input).features();
  }

  @Override
  public DecodedMappingResult mapResult(UUID id, MappingProperties properties, byte[] input) {
    var words = new String(input, StandardCharsets.UTF_8).trim().split(SEPARATOR);
    return switch (words[0]) {
      case OBJECT ->
          DecodedMappingResult.fromFeatures(
              ID,
              VERSION,
              NAME,
              List.of(
                  object(
                      properties.sourceId(),
                      words[1],
                      Double.parseDouble(words[2]),
                      Double.parseDouble(words[3]),
                      Long.parseLong(words[4]))));
      case JOIN -> groupChange(GroupChange.join(words[1], words[2]));
      case LEAVE -> groupChange(GroupChange.leave(words[1], words[2]));
      case RETIRE -> groupChange(GroupChange.retire(words[1]));
      default -> throw new IllegalArgumentException("Unknown command " + words[0]);
    };
  }

  private static DecodedMappingResult groupChange(GroupChange change) {
    return DecodedMappingResult.acceptedNoOutput(ID, VERSION, NAME)
        .withGroupChanges(List.of(change));
  }

  private static Feature object(
      UUID source, String objectId, double latitude, double longitude, long timeMs) {
    var properties =
        new OpenCopProperties.Builder()
            .id(UUID.randomUUID())
            .version(String.valueOf(VERSION))
            .objectId(objectId)
            .source(source)
            .kind(KIND)
            .displayName(objectId)
            .timestampz(new Timestampz(timeMs, timeMs, timeMs + LIVE_FOR.toMillis()))
            .element(new PointElement.Builder().type(ElementTypes.POINT).build())
            .build();
    return OpenCopPropertiesParser.writeToFeature(properties, new Point(longitude, latitude));
  }
}
