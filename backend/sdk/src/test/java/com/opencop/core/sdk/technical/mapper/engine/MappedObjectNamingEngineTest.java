// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.mapper.engine;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.policy.mapping.MappedObjectIdPolicy;
import com.opencop.core.sdk.model.mapper.MappingRequest;
import com.opencop.core.sdk.model.mapper.MappingResponse;
import com.opencop.core.sdk.model.mapper.OnMissing;
import com.opencop.core.sdk.model.mapper.config.JsonFormatConfig;
import com.opencop.core.sdk.model.mapper.profile.DynamicMapper;
import com.opencop.core.sdk.model.mapper.rules.MappedTargetField;
import com.opencop.core.sdk.model.mapper.rules.MappingRule;
import com.opencop.core.sdk.model.mapper.rules.TargetField;
import com.opencop.core.sdk.model.mapper.selector.RecordSelector;
import com.opencop.core.sdk.model.mapper.source.JsonPathSource;
import com.opencop.core.sdk.technical.mapper.MapperFacade;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

/** How a rule-based mapper names the objects its rules name none for. */
@SpringJUnitConfig(MappingEngineTestConfig.class)
class MappedObjectNamingEngineTest {

  private static final UUID RECORD = UUID.fromString("00000000-0000-4000-8000-000000000d01");
  private static final UUID OTHER_RECORD = UUID.fromString("00000000-0000-4000-8000-000000000d02");
  private static final String TRACKS =
      """
      {"tracks": [
        {"id": "alpha", "lat": 39.95, "lon": -75.16, "name": "Alpha"},
        {"id": "bravo", "lat": 39.96, "lon": -75.17, "name": "Bravo"}
      ]}""";

  @Autowired MapperFacade facade;

  /** Each is named after the record and its place, so mapping the record again maps the same. */
  @Test
  void aFeatureNoRuleNamesIsNamedAfterItsRecordAndPlace() {
    var profile = profile(false);

    var first = objectIds(map(RECORD, profile));

    assertThat(first)
        .containsExactly(
            MappedObjectIdPolicy.objectIdOf(RECORD, 0), MappedObjectIdPolicy.objectIdOf(RECORD, 1));
    assertThat(objectIds(map(RECORD, profile))).isEqualTo(first);
    assertThat(objectIds(map(OTHER_RECORD, profile))).doesNotContainAnyElementsOf(first);
  }

  @Test
  void aFeatureARuleNamesKeepsItsName() {
    assertThat(objectIds(map(RECORD, profile(true)))).containsExactly("alpha", "bravo");
  }

  private MappingResponse map(UUID recordId, DynamicMapper profile) {
    return facade.map(
        new MappingRequest(
            recordId,
            new MappingProperties(UUID.randomUUID(), UUID.randomUUID(), false),
            profile,
            TRACKS.getBytes(StandardCharsets.UTF_8)));
  }

  private static List<String> objectIds(MappingResponse response) {
    var objectIds = new ArrayList<String>();
    response
        .records()
        .forEach(
            mapped ->
                mapped
                    .output()
                    .forEach(
                        feature ->
                            objectIds.add(
                                OpenCopPropertiesParser.readFromFeature(feature).getObjectId())));
    return objectIds;
  }

  private static DynamicMapper profile(boolean namesObjects) {
    var rules = new ArrayList<MappingRule>();
    rules.add(rule(TargetField.GEOMETRY_LAT, "/lat"));
    rules.add(rule(TargetField.GEOMETRY_LON, "/lon"));
    rules.add(rule(TargetField.DISPLAY_NAME, "/name"));
    if (namesObjects) {
      rules.add(rule(TargetField.OBJECT_ID, "/id"));
    }
    return new DynamicMapper(
        UUID.randomUUID(),
        true,
        new JsonFormatConfig(false),
        new RecordSelector(new JsonPathSource("/tracks"), OnMissing.ERROR),
        rules);
  }

  private static MappingRule rule(TargetField target, String pointer) {
    return new MappingRule(
        UUID.randomUUID(),
        true,
        new MappedTargetField(target),
        null,
        new JsonPathSource(pointer),
        List.of(),
        OnMissing.ERROR,
        null,
        null);
  }
}
