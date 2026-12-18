// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.ports.gateway.objectgroup;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** The durable record of Object Group memberships: the only one there is. */
public interface ObjectGroupMembershipStore {

  /**
   * A batch's steps, given each of its sources as the host's write guard holds it: empty once it is
   * gone. Asked for once, inside the transaction that records them, with every source the batch
   * names.
   */
  @FunctionalInterface
  interface BatchSteps {
    List<MembershipChanges> given(Map<UUID, Optional<HeldConnection>> sources);
  }

  /**
   * Holds the batch's sources through the host's write guard, so archiving one or moving it to
   * another integration waits for the batch, and the batch after it sees the change. It then asks
   * for the batch's steps given each source as held, which leave out what may no longer be recorded
   * for it, and records them together, one after the other. Each step first changes whole groups:
   * ends their memberships, but those a member list keeps, forgets they were gone upstream by
   * removing their Group Observation, then writes one for those retired upstream while the host
   * holds them. It then records the step's net joins and leaves. A join to a group recorded gone is
   * not recorded, whether it was recorded gone before the batch or by it, so a stream records the
   * same memberships however it is split into batches. A group recorded gone keeps the time it was
   * first recorded until it is forgotten.
   *
   * <p>Repeating steps that committed, as a retried batch does, records the same memberships but
   * for one case: a join followed in its batch by the reactivation of a group recorded gone before
   * the batch is dropped the first time and recorded on the repeat, the reactivation having
   * forgotten the group was gone. A group the steps forget and then record gone again also takes
   * the repeat's time. Steps applied after later ones, as by a consumer finishing a batch whose
   * partition moved on, apply as they come: an old retirement records gone again a group
   * reactivated since. All three are accepted: telling a repeat or a stale batch from new messages
   * would take knowing which messages were already applied.
   *
   * <p>A repeat also reports none of the memberships that a member list hiding what it leaves
   * orphaned ended, none being left to end. Should the batch fail after its steps committed and
   * before it published their hides, what the list left out stays on the live map until it is
   * hidden another way or goes stale. That is accepted too, the window lasting from the commit to
   * the publish: closing it would take keeping each such membership until its hide is published.
   *
   * <p>The steps commit in one transaction with the revision they count for each source they
   * changed, so a source's revisions follow each other as its changes commit.
   *
   * @param sources every source the batch names
   * @param steps the batch's steps, given its sources as held
   * @return each step as it took effect: its group-wide changes, then the memberships it started or
   *     ended one by one, in order, those a member list left out first; the groups the steps
   *     changed that the host holds, read under the sources' share locks; the Memberships of the
   *     groups the host created in them; each changed source's new revision, counting the host's
   *     creates and deletes as changes; and every membership ended in a group whose first ending
   *     was a member list hiding what it leaves orphaned
   */
  RecordedSteps recordSteps(Set<UUID> sources, BatchSteps steps);
}
