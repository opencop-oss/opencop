// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.RecordedGroupChanges;
import com.opencop.processor.business.usecase.dataimport.ImportBatch;
import com.opencop.processor.business.usecase.dataimport.ImportBatch.WrittenImports;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import java.util.List;
import java.util.Objects;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Records what a raw batch yields before it is published: what its imports produced and forgot,
 * then its Object Group memberships, then the files its sources attached, in one transaction. A
 * batch that fails to record then leaves the import record as it was, so trying it again resolves
 * its changes by import against the same objects: a join followed in its batch by a forget of its
 * import still finds them.
 *
 * <p>The batch's Object Group changes are announced once it committed, so browsers never hear of a
 * revision a failed batch rolls back and its retry counts again.
 */
public class RawBatchRecorder {

  private final TransactionOperations transactions;
  private final GroupChangeRecorder groupChanges;
  private final ReportedFileAttachments fileAttachments;

  public RawBatchRecorder(
      TransactionOperations transactions,
      GroupChangeRecorder groupChanges,
      ReportedFileAttachments fileAttachments) {
    this.transactions = Objects.requireNonNull(transactions, "transactions");
    this.groupChanges = Objects.requireNonNull(groupChanges, "groupChanges");
    this.fileAttachments = Objects.requireNonNull(fileAttachments, "fileAttachments");
  }

  /**
   * A batch writing no import and attaching no file opens no transaction of its own, as most
   * batches do neither: its imports, written, hold no source.
   *
   * @return the batch's imports as written, to hide and then forget what their hides saw, and the
   *     memberships it ended in the groups whose first ending was a member list asking to hide what
   *     it leaves orphaned
   */
  public RecordedBatch recordBatch(
      ImportBatch imports, List<ObjectGroupMessage> groupMessages, List<ReportedFiles> files) {
    if (!imports.hasWrites() && files.isEmpty()) {
      var written = imports.write();
      var recorded = groupChanges.recordBatch(groupMessages);
      groupChanges.announce(recorded.announcements());
      return new RecordedBatch(written, recorded.leftOutToHide());
    }
    var recorded =
        transactions.execute(
            _ -> {
              var written = imports.write();
              var groups = groupChanges.recordBatch(groupMessages);
              fileAttachments.linkBatch(files);
              return new Recorded(written, groups);
            });
    groupChanges.announce(recorded.groups().announcements());
    return new RecordedBatch(recorded.written(), recorded.groups().leftOutToHide());
  }

  /**
   * What recording a batch yields once it committed.
   *
   * @param written the batch's imports as written
   * @param leftOutToHide the Memberships ended in the groups whose first ending was a member list
   *     asking to hide what it leaves orphaned, in order
   */
  public record RecordedBatch(WrittenImports written, List<MembershipChange> leftOutToHide) {

    public RecordedBatch {
      leftOutToHide = List.copyOf(leftOutToHide);
    }
  }

  /** What the batch's transaction recorded, its group changes' announcements to send once done. */
  private record Recorded(WrittenImports written, RecordedGroupChanges groups) {}
}
