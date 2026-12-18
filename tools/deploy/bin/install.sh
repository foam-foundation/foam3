#!/bin/bash

# TODO:
# - configuration to not split deployment between /mnt and /opt
# - configuration for group name and id

APP_NAME=
APP_HOME=
VERSION=
USER=
USER_ID=
WEB_PORT=0
FOAM_TARBALL=
FOAM_REMOTE_OUTPUT=/tmp/tar_extract
BACKUP=true
CLUSTER=false
UNIQUE=true
RESTART=true
STEP=all
START_CHECK_SECONDS=15

MACOS='darwin*'
LINUXOS='linux-gnu'
IS_MAC=0
IS_LINUX=0

if [[ $OSTYPE =~ $MACOS ]]; then
    IS_MAC=1
elif [[ $OSTYPE =~ $LINUXOS ]]; then
    IS_LINUX=1
fi

function info {
    # Redirect stdout to stderr, as stderr is reported to remote caller
    >&2 echo "INFO :: "$@;
}

function error {
    >&2 echo "ERROR :: "$@;
}

function quit {
    error "[$HOSTNAME] Remote Install Failed"
    exit 1
}

function usage {
    info "Usage: $0 [OPTIONS]"
    info ""
    info "Options are:"
    info "  -A app-home       : Application deployment directory"
    info "  -B <true | false> : Backup"
    info "  -C <true | false> : Configure as Medusa mediator"
    info "  -T <path>         : Remote location of tarball"
    info "  -E <path>         : Remote directory tarball is extracted to, default to /tmp/tar_extract"
    info "  -N <app-name>     : Application name, also prefix of jar file"
    info "  -Q <true | false | path> : Persistent mnt path. true uses /mnt/name/HOSTNAME, false uses /mnt/name, path uses exact value. Defaults to true"
    info "  -R <true | false> : Issue systemd restart on succesful deployment, defaults to true"
    info "  -S <all | stage | switch> : stage installs the new version beside the running one; switch stops, re-points and writes the unit; all does both. Defaults to all"
    info "  -U user name      : Configure to run application under this user (and group)"
    info "  -Y user id        : Confiugre to run application under this user id (and group id)"
    info "  -V version        : Application version"
    info "  -W port           : Configure application Web port"
    info ""
}

while getopts "A:B:C:E:N:Q:R:S:T:U:V:W:Y:" opt ; do
    case $opt in
        A) APP_HOME=${OPTARG};;
        B) BACKUP=${OPTARG};;
        C) CLUSTER=${OPTARG};;
        E) FOAM_REMOTE_OUTPUT=$OPTARG;;
        N) APP_NAME=${OPTARG};;
        Q) UNIQUE=${OPTARG};;
        R) RESTART=${OPTARG};;
        S) STEP=${OPTARG};;
        T) FOAM_TARBALL=${OPTARG};;
        U) USER=${OPTARG};;
        V) VERSION=${OPTARG};;
        W) WEB_PORT=${OPTARG};;
        Y) USER_ID=${OPTARG};;
        ?) usage; exit 0;;
   esac
done

FOAM_ROOT=/opt/${APP_NAME}
if [ -n "${APP_HOME}" ]; then
    FOAM_ROOT=${APP_HOME}
fi
info "FOAM_ROOT [$FOAM_ROOT]"
FOAM_HOME=${FOAM_ROOT}-${VERSION}
LIVE_HOME=$(readlink ${FOAM_ROOT})
MNT_HOME=/mnt/${APP_NAME}
if [[ -z "${UNIQUE}" || ${UNIQUE} = "false" ]]; then
    UNIQUE_HOME=${MNT_HOME}
elif [[ ${UNIQUE} = "true" ]]; then
    UNIQUE_HOME=${MNT_HOME}/$HOSTNAME
else
    UNIQUE_HOME=${UNIQUE%/}
    MNT_HOME=$(dirname "${UNIQUE_HOME}")
fi
SHARED_HOME=${MNT_HOME}
FILES_HOME=${MNT_HOME}/files
LOG_HOME=${UNIQUE_HOME}/logs
SAF_HOME=${UNIQUE_HOME}/saf
JOURNAL_HOME=${UNIQUE_HOME}/journals
CONF_HOME=${UNIQUE_HOME}/conf
BACKUP_HOME=${UNIQUE_HOME}/backups
VAR_HOME=${UNIQUE_HOME}/var
SYSTEM_SERVICE_FILE=/lib/systemd/system/$APP_NAME.service
GROUP=$USER
GROUP_ID=$USER_ID

function backupFiles {
    info "[$HOSTNAME] Running Files backup"
    # skip on first install
    if [ ! -d ${MNT_HOME} ]; then
        return;
    fi

    if [ ! -d ${BACKUP_HOME}/journals ]; then
        mkdir -p ${BACKUP_HOME}/journals 
        chgrp $GROUP ${BACKUP_HOME}/journals
        chmod 750 ${BACKUP_HOME}/journals
    fi

    if [ ! -d ${BACKUP_HOME}/logs ]; then
        mkdir -p ${BACKUP_HOME}/logs 
        chgrp $GROUP ${BACKUP_HOME}/logs
        chmod 750 ${BACKUP_HOME}/logs
    fi

    # clear and copy journals and logs
    # tar'ing the live directories will fail with changed files.
    rm -rf ${BACKUP_HOME}/journals
    if [ -d ${JOURNAL_HOME} ]; then
        cp -r ${JOURNAL_HOME} ${BACKUP_HOME}/
    fi
    rm -rf ${BACKUP_HOME}/logs
    if [ -d ${LOG_HOME} ]; then
        cp -r ${LOG_HOME} ${BACKUP_HOME}/
    fi

    # Move same/duplicate version installation.
    if [ -d $FOAM_HOME ]; then
        FOAM_BACKUP=${BACKUP_HOME}/$(basename ${FOAM_HOME})-$(date +%s)-backup.tar.gz
        info "[$HOSTNAME] ${FOAM_HOME} found, backing up to ${FOAM_BACKUP}"
        if [ -d ${BACKUP_HOME}/journals ]; then
            tar -czf  ${FOAM_BACKUP} -C ${FOAM_HOME} . ${BACKUP_HOME}/journals ${BACKUP_HOME}/logs
        fi

        if [ ! $? -eq 0 ]; then
            error "[$HOSTNAME] Couldn't backup ${FOAM_HOME} to ${FOAM_BACKUP}"
            quit
        fi
        if [ -d ${FOAM_BACKUP} ]; then
            chgrp $GROUP ${FOAM_BACKUP}
            chmod 750 ${FOAM_BACKUP}
        fi
    fi
}

function cleanupFiles {
    if [ -d ${FOAM_HOME}/lib ]; then
        sudo rm -rf ${FOAM_HOME}/lib
    fi
}

function installFiles {
    info "[$HOSTNAME] Installing ${APP_NAME} to ${FOAM_HOME}"

    if [ ! -d $FOAM_HOME ]; then
        mkdir -p ${FOAM_HOME}
    fi
    chown $USER:$GROUP $FOAM_HOME

    if [ ! -d ${FOAM_HOME}/lib ]; then
        mkdir -p ${FOAM_HOME}/lib
    fi
    chown $USER:$GROUP ${FOAM_HOME}/lib
    chmod 750 ${FOAM_HOME}/lib

    cp -r ${FOAM_REMOTE_OUTPUT}/lib/* ${FOAM_HOME}/lib || return 1

    if [ ! -d ${FOAM_HOME}/bin ]; then
        mkdir -p ${FOAM_HOME}/bin
    fi
    chown $USER:$GROUP ${FOAM_HOME}/bin
    chmod 750 ${FOAM_HOME}/bin

    cp -r ${FOAM_REMOTE_OUTPUT}/bin/* ${FOAM_HOME}/bin || return 1

    if [ ! -d ${FOAM_HOME}/etc ]; then
        mkdir -p ${FOAM_HOME}/etc
    fi
    cp -r ${FOAM_REMOTE_OUTPUT}/etc/* ${FOAM_HOME}/etc || return 1
    chown $USER:$GROUP ${FOAM_HOME}/etc
    chmod -R 750 ${FOAM_HOME}/etc

    if [ -f ${FOAM_HOME}/etc/shrc.local ]; then
        chown $USER:$GROUP ${FOAM_HOME}/etc/shrc.local
    fi

    if [ ! -d ${MNT_HOME} ]; then
        mkdir -p ${MNT_HOME}
    fi
    chown $USER:$GROUP ${MNT_HOME}
    chmod 750 ${MNT_HOME}

    if [ ! -d ${CONF_HOME} ]; then
        mkdir -p ${CONF_HOME}
    fi

    if [ ! -f "${CONF_HOME}/shrc.custom" ]; then
        info '#!/bin/bash' > ${CONF_HOME}/shrc.custom
        if [[ ${CLUSTER} = "true" ]]; then
            info 'JAVA_OPTS="${JAVA_OPTS} -DCLUSTER=true"' >> ${CONF_HOME}/shrc.custom
            info 'JAVA_OPTS="${JAVA_OPTS} -Xmx8096m"' >> ${CONF_HOME}/shrc.custom
        else
            info 'JAVA_OPTS="${JAVA_OPTS} -Xmx4096m"' >> ${CONF_HOME}/shrc.custom
        fi
    fi
    chown -R $USER:$GROUP ${CONF_HOME}
    chmod -R 750 ${CONF_HOME}

    if [ ! -d ${LOG_HOME} ]; then
        mkdir -p ${LOG_HOME}
    fi
    chown $USER:$GROUP ${LOG_HOME}
    chmod 750 ${LOG_HOME}

    if [ ! -d ${VAR_HOME} ]; then
        mkdir -p ${VAR_HOME}
    fi
    chown -R $USER:$GROUP ${VAR_HOME}
    chmod 750 ${VAR_HOME}

    if [ ! -d ${JOURNAL_HOME} ]; then
        mkdir ${JOURNAL_HOME}
    fi

    chown -R $USER:$GROUP ${JOURNAL_HOME}
    chmod 750 ${JOURNAL_HOME}
 #   chmod -R 640 ${JOURNAL_HOME}/*

    if [ ! -d ${FILES_HOME} ]; then
        mkdir -p ${FILES_HOME}
    fi
    chown -R $USER:$GROUP ${FILES_HOME}
    chmod 750 ${FILES_HOME}

    if [ ! -d ${SAF_HOME} ]; then
        mkdir -p ${SAF_HOME}
    fi
    chown -R $USER:$GROUP ${SAF_HOME}
    chmod 750 ${SAF_HOME}
}

function checkJava {
    # Load the main class without running it, so a build for a newer Java fails here and not after the stop.
    BIN_JAR=${FOAM_REMOTE_OUTPUT}/lib/${APP_NAME}-${VERSION}.jar
    MAIN_CLASS=$(unzip -p "${BIN_JAR}" META-INF/MANIFEST.MF | grep "Main-Class:" | awk '{print $2}' | tr -d '\r')
    JAVA_CHECK=$(/usr/bin/java --dry-run -cp "${FOAM_REMOTE_OUTPUT}/lib/*" ${MAIN_CLASS} 2>&1)
    if [ ! $? -eq 0 ]; then
        error "[$HOSTNAME] ${BIN_JAR} does not load on /usr/bin/java: ${JAVA_CHECK}"
        quit
    fi
}

function setupUser {
    info "[$HOSTNAME] Verify user and group"
    if [[ $IS_LINUX -eq 1 ]]; then
        id -u $USER > /dev/null
        if [ $? -eq 1 ]; then
            info "[$HOSTNAME] User $USER not found, creating user"
            groupadd --force --gid $GROUP_ID $GROUP
            useradd -g $USER --uid $USER_ID -m -s /bin/false $USER
            usermod -L $USER
        fi

        # test and set umask
        USER_HOME="$(grep "$USER" /etc/passwd | cut -d':' -f6)"
        BASHRC="$USER_HOME/.bashrc"
        if [ ! -f "$BASHRC" ]; then
            touch "$BASHRC"
        fi
        if grep -Fxq "umask" "$BASHRC"; then
            sed -i 's/umask.*/umask 027/' "$BASHRC"
        else
            info "umask 027" >> "$BASHRC"
        fi

        # Setup ubuntu user
        if id "ubuntu" > /dev/null 2>&1 && ! id -nG "ubuntu" | grep -qw "$USER"; then
            sudo usermod -a -G $USER ubuntu
        fi
    fi
    #TODO: add MacOS support.
    # see https://blog.travismclarke.com/post/osx-cli-user-management/
    # https://apple.stackexchange.com/questions/307173/creating-a-group-via-users-groups-in-command-line
    #if [[ $IS_MAC -eq 1 ]]; then
    #    dscl . -read /Users/foam > /dev/null
    #fi
}

function setupSymLink {
    info "[$HOSTNAME] Running SymLink setup"
    if [ -h ${FOAM_ROOT} ]; then
        unlink ${FOAM_ROOT}
    elif [ -d ${FOAM_ROOT} ]; then
        BACKUP_DIR="${FOAM_ROOT}.$(date +%s).bak"
        info "[$HOSTNAME] Found old ${FOAM_ROOT} dir, moving to ${BACKUP_DIR}"
        mv ${FOAM_ROOT} ${BACKUP_DIR} || return 1
    fi

    ln -s ${FOAM_HOME} ${FOAM_ROOT} || return 1

    if [ -h ${FOAM_HOME}/journals ]; then
        unlink ${FOAM_HOME}/journals
    fi

    if [ -d ${JOURNAL_HOME} ]; then
        ln -s ${JOURNAL_HOME} ${FOAM_HOME}/journals || return 1
    fi

    if [ -h ${FOAM_HOME}/logs ]; then
        unlink ${FOAM_HOME}/logs
    fi

    if [ -d ${LOG_HOME} ]; then
        ln -s ${LOG_HOME} ${FOAM_HOME}/logs || return 1
    fi

    if [ -h ${FOAM_HOME}/conf ]; then
        unlink ${FOAM_HOME}/conf
    fi

    if [ -d ${CONF_HOME} ]; then
        ln -s ${CONF_HOME} ${FOAM_HOME}/conf || return 1
    fi

    if [ -h ${FOAM_HOME}/var ]; then
        unlink ${FOAM_HOME}/var
    fi

    if [ -d ${VAR_HOME} ]; then
        ln -s ${VAR_HOME} ${FOAM_HOME}/var || return 1
    fi

    if [ -h ${JOURNAL_HOME}/largefiles ]; then
        unlink ${JOURNAL_HOME}/largefiles
    fi

    if [ -d ${JOURNAL_HOME} ]; then
        ln -s ${FILES_HOME} ${JOURNAL_HOME}/largefiles || return 1
    fi

    if [ -d ${SAF_HOME} ]; then
        ln -f -s ${SAF_HOME} ${FOAM_HOME}/saf || return 1
    fi
}

function checkStaged {
    for f in lib/${APP_NAME}-${VERSION}.jar bin/run.sh etc/system.service; do
        if [ ! -f ${FOAM_HOME}/${f} ]; then
            error "[$HOSTNAME] ${FOAM_HOME}/${f} is missing, run the stage step first"
            quit
        fi
    done
}

function stopService {
    # all stops early when it redeploys the live version; the switch must not stop twice.
    if [ "${STOPPED}" == "true" ]; then
        return 0
    fi
    info "[$HOSTNAME] Stopping ${APP_NAME}"
    if [[ ${CLUSTER} = "true" ]]; then
        # Allow mediator to offline gracefully
        touch /tmp/OFFLINE;
        sleep 5;
        rm /tmp/OFFLINE;
    fi

    systemctl list-units | grep ${APP_NAME}.service &> /dev/null
    if [ $? -eq 0 ]; then
        sudo systemctl stop $APP_NAME || return 1
        sudo systemctl disable $APP_NAME || return 1
    fi
    STOPPED=true
}

function setupSystemd {
    info "[$HOSTNAME] Running Systemd setup"
    if [ -h ${SYSTEM_SERVICE_FILE} ]; then
        sudo rm "${SYSTEM_SERVICE_FILE}"
    fi

    SERVICE_FILE="${FOAM_HOME}/etc/${APP_NAME}.service"
    sudo -- sh -c "cd ${FOAM_HOME}/etc && cp system.service ${APP_NAME}.service && chown ${USER}:${GROUP} ${APP_NAME}.service" || return 1
    sed -i -e "s/FOAM_ROOT/${FOAM_ROOT//\//\\\/}/g" ${SERVICE_FILE}
    sed -i -e "s/APP_NAME/${APP_NAME}/g" ${SERVICE_FILE}
    sed -i -e "s/VERSION/${VERSION}/g" ${SERVICE_FILE}
    sed -i -e "s/USER/${USER}/g" ${SERVICE_FILE}
    sed -i -e "s/GROUP/${GROUP}/g" ${SERVICE_FILE}
    sed -i -e "s/WEB_PORT/${WEB_PORT}/g" ${SERVICE_FILE}
    sed -i -e "s/CLUSTER/${CLUSTER}/g" ${SERVICE_FILE}

    sudo ln -s ${SERVICE_FILE} ${SYSTEM_SERVICE_FILE} || return 1

    sudo systemctl daemon-reload || return 1
    sudo systemctl enable ${APP_NAME} || return 1
}

function keepLive {
    # Keep the running release's files until the new ones are installed, so a failed redeploy can put them back.
    PREV_HOME=${FOAM_HOME}.prev
    sudo rm -rf ${PREV_HOME}
    mkdir -p ${PREV_HOME} || return 1
    if [ -d ${FOAM_HOME}/lib ]; then
        mv ${FOAM_HOME}/lib ${PREV_HOME}/lib || return 1
    fi
    for d in bin etc; do
        if [ -d ${FOAM_HOME}/${d} ]; then
            cp -a ${FOAM_HOME}/${d} ${PREV_HOME}/${d} || return 1
        fi
    done
}

function restoreLive {
    info "[$HOSTNAME] Restoring the previous files of ${FOAM_HOME}"
    for d in lib bin etc; do
        if [ -d ${PREV_HOME}/${d} ]; then
            sudo rm -rf ${FOAM_HOME}/${d}
            mv ${PREV_HOME}/${d} ${FOAM_HOME}/${d}
        fi
    done
    sudo rm -rf ${PREV_HOME}
}

function restart {
    sudo systemctl restart ${APP_NAME} || return 1
    # Type=simple reports the start once run.sh runs, so check the JVM is still the same process after its first seconds.
    PID=$(systemctl show -p MainPID --value ${APP_NAME})
    sleep ${START_CHECK_SECONDS}
    if [ "${PID}" == "0" ] || ! systemctl is-active --quiet ${APP_NAME} || [ "$(systemctl show -p MainPID --value ${APP_NAME})" != "${PID}" ]; then
        error "[$HOSTNAME] ${APP_NAME} did not stay up for ${START_CHECK_SECONDS} s after the restart"
        return 1
    fi
}

function rollbackSwitch {
    error "[$HOSTNAME] Install of ${FOAM_HOME} failed"
    if [ -n "${PREV_HOME}" ]; then
        restoreLive
    fi
    if [ -n "${LIVE_HOME}" ]; then
        info "[$HOSTNAME] Restoring ${FOAM_ROOT} -> ${LIVE_HOME}"
        ln -sfn ${LIVE_HOME} ${FOAM_ROOT}
        # enable left /etc/systemd/system links to the new unit, which win over ${SYSTEM_SERVICE_FILE} and which a later enable keeps.
        sudo systemctl disable ${APP_NAME}
        if [ -f ${LIVE_HOME}/etc/${APP_NAME}.service ]; then
            sudo ln -sfn ${LIVE_HOME}/etc/${APP_NAME}.service ${SYSTEM_SERVICE_FILE}
        fi
        sudo systemctl daemon-reload
        sudo systemctl enable ${APP_NAME}
        # A release that kept exiting hits StartLimitBurst, and systemd refuses a start until the failure is reset.
        sudo systemctl reset-failed ${APP_NAME}
        restart
    elif [ -n "${BACKUP_DIR}" ]; then
        info "[$HOSTNAME] Restoring ${FOAM_ROOT} from ${BACKUP_DIR}"
        rm -f ${FOAM_ROOT}
        mv ${BACKUP_DIR} ${FOAM_ROOT}
    fi
    quit
}

case "${STEP}" in
    all|stage|switch) ;;
    *) error "[$HOSTNAME] Unknown step ${STEP}, expected all, stage or switch"; quit;;
esac

info "[$HOSTNAME] Installing ${APP_NAME} on remote server, step ${STEP}"

if [ "${STEP}" != "switch" ]; then
    if [ ! -f ${FOAM_TARBALL} ]; then
        error "[$HOSTNAME] Tarball ${FOAM_TARBALL} doesn't exist on remote server"
        quit
    fi

    if [ -d ${FOAM_REMOTE_OUTPUT} ]; then
        rm -rf ${FOAM_REMOTE_OUTPUT}
    fi

    mkdir -p ${FOAM_REMOTE_OUTPUT}

    info "[$HOSTNAME] Extracting tarball ${FOAM_TARBALL}"

    tar -xzf ${FOAM_TARBALL} -C ${FOAM_REMOTE_OUTPUT}

    if [ ! $? -eq 0 ]; then
        error "[$HOSTNAME] Extracting tarball failed"
        quit
    fi

    checkJava

    setupUser

    if [ "${BACKUP}" == "true" ]; then
        backupFiles
    fi

    if [ "${LIVE_HOME}" == "${FOAM_HOME}" ]; then
        if [ "${STEP}" == "stage" ]; then
            error "[$HOSTNAME] ${FOAM_HOME} is the running release; stage another version, or redeploy it with step all"
            quit
        fi
        # Redeploying the running version replaces the libraries it has loaded, so stop it first.
        stopService || rollbackSwitch
        keepLive || rollbackSwitch
    fi

    cleanupFiles

    if ! installFiles; then
        error "[$HOSTNAME] Copying ${FOAM_REMOTE_OUTPUT} to ${FOAM_HOME} failed"
        # Nothing is stopped yet for a new version; a redeploy of the live one has stopped it.
        if [ "${STOPPED}" == "true" ]; then
            rollbackSwitch
        fi
        quit
    fi
fi

if [ "${STEP}" != "stage" ]; then
    checkStaged

    # Stop before re-pointing ${FOAM_ROOT}, so the old JVM never loads the new release's files.
    stopService || rollbackSwitch

    setupSymLink || rollbackSwitch

    setupSystemd || rollbackSwitch

    if [ "${RESTART}" == "true" ]; then
        restart || rollbackSwitch
    fi
fi

if [ -n "${PREV_HOME}" ]; then
    sudo rm -rf ${PREV_HOME}
fi

exit 0
