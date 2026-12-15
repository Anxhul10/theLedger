package com.theLedger.staff.adapter;

import com.theLedger.shared.config.theLedgerProperties;
import com.theLedger.shared.security.Role;
import com.theLedger.staff.application.StaffRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** The first manager has to come from somewhere; configuration names them, and only if they have no role yet. */
@Component
class StaffBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(StaffBootstrap.class);

    private final StaffRepository staff;
    private final theLedgerProperties props;

    StaffBootstrap(StaffRepository staff, theLedgerProperties props) {
        this.staff = staff;
        this.props = props;
    }

    @Override
    public void run(ApplicationArguments args) {
        for (String subject : props.security().bootstrapManagers()) {
            if (!subject.isBlank() && staff.insertIfAbsent(subject.strip(), Role.MANAGER)) {
                log.info("bootstrapped manager {}", subject.strip());
            }
        }
    }
}
