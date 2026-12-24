FROM gcc:14-bookworm

RUN apt-get update \
    && apt-get install --no-install-recommends -y gdb \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 runner \
    && useradd --uid 10001 --gid runner --no-create-home --shell /usr/sbin/nologin runner

COPY src/execution/runners/CTraceDriver.py /opt/CTraceDriver.py

WORKDIR /workspace
USER 10001:10001
