// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.mapper.engine;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.opencop.core.sdk.model.mapper.MappingRequest;
import com.opencop.core.sdk.model.mapper.OnMissing;
import com.opencop.core.sdk.model.mapper.config.JsonFormatConfig;
import com.opencop.core.sdk.model.mapper.profile.DynamicMapper;
import com.opencop.core.sdk.model.mapper.rules.MappedTargetField;
import com.opencop.core.sdk.model.mapper.rules.MappingRule;
import com.opencop.core.sdk.model.mapper.rules.TargetField;
import com.opencop.core.sdk.model.mapper.selector.RecordSelector;
import com.opencop.core.sdk.model.mapper.source.JsonPathSource;
import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.media.IconUrls;
import com.opencop.core.sdk.technical.mapper.MapperFacade;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.elements.MediaIconElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

/**
 * A bundled icon is named by a mapped feature's href whatever format the mapper reads: here, a JSON
 * document beside it names it relative to itself, as a KML would.
 */
@SpringJUnitConfig(MappingEngineTestConfig.class)
class BundledIconMappingEngineTest {

  @Autowired MapperFacade facade;

  @Test
  void aJsonMappingNamesAnIconItsArchiveBundles() {
    var marker =
        new BundledIcon(
            "data/icons/marker.png", UUID.randomUUID(), "image/png", new byte[] {1}, 16, 16);
    var bundled = new BundledIcons(new byte[] {0}, List.of(marker), List.of("data/tracks.json"));
    var profile =
        new DynamicMapper(
            UUID.randomUUID(),
            true,
            new JsonFormatConfig(false),
            new RecordSelector(new JsonPathSource("/tracks"), OnMissing.ERROR),
            List.of(
                rule(TargetField.GEOMETRY_LAT, "/lat"),
                rule(TargetField.GEOMETRY_LON, "/lon"),
                rule(TargetField.ELEMENT_ICON_LOCATION, "/icon")));
    var json =
        """
        {"tracks": [{"lat": 39.9526, "lon": -75.1652, "icon": "icons/marker.png"}]}
        """;

    var response =
        facade.map(
            new MappingRequest(
                UUID.randomUUID(),
                new MappingProperties(UUID.randomUUID(), UUID.randomUUID(), false, bundled),
                profile,
                json.getBytes(StandardCharsets.UTF_8)));

    assertFalse(response.hasErrors());
    var element =
        OpenCopPropertiesParser.readFromFeature(response.records().getFirst().output().getFirst())
            .getElement();
    assertEquals(IconUrls.of(marker), element.get(MediaIconElement.HREF));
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
