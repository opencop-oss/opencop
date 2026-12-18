// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import java.util.Objects;
import java.util.concurrent.CompletableFuture;

/**
 * One task attempt's or one on-connect action attempt's right to use what its context lent.
 * Revoking it ends every facility lent under it at once, and stops the call it was lent for: a
 * capability that ignores its interruption cannot go on acting for the connection. A call already
 * past the check may still finish.
 */
public final class Lease {

  private final String holder;
  private final CompletableFuture<Void> revoked = new CompletableFuture<>();

  /**
   * @param holder what the lease is for, named in the refusal once it ends
   */
  public Lease(String holder) {
    this.holder = Objects.requireNonNull(holder, "holder");
  }

  /** Ends the lease, however the attempt ended. */
  public void revoke() {
    revoked.complete(null);
  }

  public boolean isRevoked() {
    return revoked.isDone();
  }

  /** Completes once the lease is revoked. */
  public CompletableFuture<Void> revocation() {
    return revoked.copy();
  }

  /**
   * @throws IllegalStateException once the lease is revoked
   */
  public void check() {
    if (isRevoked()) {
      throw new IllegalStateException(holder + " is over");
    }
  }
}
