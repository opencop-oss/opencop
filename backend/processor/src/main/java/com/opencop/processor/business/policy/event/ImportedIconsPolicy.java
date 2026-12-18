// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.event;

import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.IconUrls;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.elements.MediaIconElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import org.geojson.Feature;

/**
 * Which of the icons an imported archive bundles its mapped features use: only those are kept, as
 * the features point at where Core serves each.
 */
public final class ImportedIconsPolicy {

  private ImportedIconsPolicy() {}

  /** The bundled icons the mapped features point at, which are the ones to keep. */
  public static List<BundledIcon> namedIn(List<Feature> features, List<BundledIcon> icons) {
    var byHref = new HashMap<String, BundledIcon>();
    icons.forEach(icon -> byHref.put(IconUrls.of(icon), icon));
    var named = new LinkedHashSet<BundledIcon>();
    for (Feature feature : features) {
      if (feature.getProperties().get(OpenCopPropertiesParser.OPENCOP_NODE)
              instanceof OpenCopProperties oc
          && oc.getElement() != null
          && oc.getElement().get(MediaIconElement.HREF) instanceof String href
          && byHref.containsKey(href)) {
        named.add(byHref.get(href));
      }
    }
    return List.copyOf(named);
  }
}
