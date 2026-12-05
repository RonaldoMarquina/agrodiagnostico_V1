#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

# 1. Crear swap de 4 GiB para respaldo durante builds Docker e inferencia CPU
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl vm.swappiness=10
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-agro-swap.conf
fi

# 2. Actualizar paquetes base e instalar herramientas mínimas
apt-get update -y
apt-get install -y ca-certificates curl gnupg git python3 python3-pip ufw

# 3. Instalar Docker Engine + Docker Compose v2 desde repositorio oficial
install -m 0755 -d /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/docker.asc ]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
fi

. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
usermod -aG docker ubuntu

# 4. Directorio de despliegue con propietario ubuntu (UID/GID 1000)
mkdir -p /opt/agrodiagnostico/.local/certs /opt/agrodiagnostico/.local/persistence /opt/agrodiagnostico/.local/ml-v1.5.0-experiment/bundles
chown -R ubuntu:ubuntu /opt/agrodiagnostico
chmod 700 /opt/agrodiagnostico/.local/certs /opt/agrodiagnostico/.local/persistence

touch /var/lib/agrodiagnostico-init-done
