package com.theLedger.document.adapter;

import com.theLedger.shared.config.theLedgerProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class S3Config {

    @Bean(destroyMethod = "close")
    S3ObjectStore objectStore(theLedgerProperties props) {
        return new S3ObjectStore(props.storage());
    }
}
