FROM eclipse-temurin:21-jdk-jammy

RUN groupadd --gid 10001 runner \
    && useradd --uid 10001 --gid runner --no-create-home --shell /usr/sbin/nologin runner

COPY src/execution/runners/JavaTraceDriver.java /opt/JavaTraceDriver.java

WORKDIR /workspace
USER 10001:10001
