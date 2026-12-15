package com.theLedger.claim.application;

import com.theLedger.claim.domain.ApprovalChain;
import com.theLedger.product.domain.LineOfBusiness;

/** Port to the authority matrix (approval_limit). */
public interface ApprovalLimits {

    ApprovalChain.Limits forLine(LineOfBusiness line);
}
