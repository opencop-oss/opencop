// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.opencop.elements;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.ArrayList;
import java.util.List;
import org.geojson.LngLatAlt;

/**
 * A MIL-STD-2525 multipoint graphic, such as a phase line or a boundary, of type {@link
 * ElementTypes#GRAPHIC}. Its geometry is a line string of the graphic's control points, in order;
 * the client renders the graphic itself from them.
 *
 * <p>{@link #SYMBOL} holds the SIDC as received: a 2525C letter code or a 2525D/E numeric code.
 * Each modifier is a field named {@link #MODIFIER_PREFIX} plus the renderer's modifier name, such
 * as {@code modifier:T_UNIQUE_DESIGNATION_1}.
 *
 * <p>A graphic converted from another drawing keeps that drawing, since its control points cannot
 * always rebuild it (a rectangle's corners from a Block's line and stem, say): {@link #OUTLINE} is
 * its positions as {@code lon, lat} pairs in one flat list, {@link #OUTLINE_CLOSED} whether they
 * bound an area, and the stroke and fill fields its style.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class GraphicElement extends Element {

  public static final String SYMBOL = "symbol";
  public static final String MODIFIER_PREFIX = "modifier:";
  public static final String STROKE_COLOR = "strokeColor";
  public static final String STROKE_WEIGHT = "strokeWeight";
  public static final String STROKE_STYLE = "strokeStyle";
  public static final String FILL_COLOR = "fillColor";
  public static final String OUTLINE = "outline";
  public static final String OUTLINE_CLOSED = "outlineClosed";

  public GraphicElement() {
    super(ElementTypes.GRAPHIC.getType());
  }

  private GraphicElement(Builder builder) {
    super(builder);
  }

  public String getSymbol() {
    return (String) get(SYMBOL);
  }

  public String getModifier(String name) {
    return (String) get(MODIFIER_PREFIX + name);
  }

  public static class Builder extends Element.Builder {
    public Builder() {
      type(ElementTypes.GRAPHIC);
    }

    public Builder symbol(String symbol) {
      return (Builder) put(SYMBOL, symbol);
    }

    public Builder modifier(String name, String value) {
      return (Builder) put(MODIFIER_PREFIX + name, value);
    }

    public Builder strokeColor(String strokeColor) {
      return (Builder) put(STROKE_COLOR, strokeColor);
    }

    public Builder strokeWeight(double strokeWeight) {
      return (Builder) put(STROKE_WEIGHT, strokeWeight);
    }

    public Builder strokeStyle(String strokeStyle) {
      return (Builder) put(STROKE_STYLE, strokeStyle);
    }

    public Builder fillColor(String fillColor) {
      return (Builder) put(FILL_COLOR, fillColor);
    }

    /** The source drawing's positions, without an area's repeated first position. */
    public Builder outline(List<LngLatAlt> positions, boolean closed) {
      var flat = new ArrayList<Double>(positions.size() * 2);
      for (LngLatAlt position : positions) {
        flat.add(position.getLongitude());
        flat.add(position.getLatitude());
      }
      put(OUTLINE, flat);
      return (Builder) put(OUTLINE_CLOSED, closed);
    }

    @Override
    public GraphicElement build() {
      return new GraphicElement(this);
    }
  }
}
