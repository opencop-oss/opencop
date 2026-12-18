// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.secrets;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.ports.gateway.secrets.SecretReadException.Failure;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class SecretReadExceptionTest {
  static Stream<SecretReadException> failures() {
    return Stream.of(
        new SecretReadException(Failure.ACCESS_DENIED, 403),
        new SecretReadException(Failure.TRANSPORT));
  }

  @ParameterizedTest
  @MethodSource("failures")
  void serialization_roundTrip_preservesSafeDiagnostics(SecretReadException original)
      throws IOException, ClassNotFoundException {
    var bytes = new ByteArrayOutputStream();
    try (var output = new ObjectOutputStream(bytes)) {
      output.writeObject(original);
    }
    try (var input = new ObjectInputStream(new ByteArrayInputStream(bytes.toByteArray()))) {
      var restored = (SecretReadException) input.readObject();
      assertThat(restored.failure()).isEqualTo(original.failure());
      assertThat(restored.httpStatus()).isEqualTo(original.httpStatus());
      assertThat(restored).hasMessage(original.getMessage()).hasNoCause();
    }
  }
}
