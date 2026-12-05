variable "aws_region" {
  description = "Región de AWS (us-east-1 recomendada por latencia con R2 ENAM y costos)."
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefijo para nombrar los recursos AWS."
  type        = string
  default     = "agrodiagnostico-prod"
}

variable "instance_type" {
  description = "Tipo de instancia EC2 elegible Free Tier (m7i-flex.large = 2 vCPU / 8 GiB RAM x86_64)."
  type        = string
  default     = "m7i-flex.large"
}

variable "root_volume_size_gb" {
  description = "Tamaño del volumen EBS gp3 cifrado en GiB."
  type        = number
  default     = 30
}

variable "admin_ssh_cidr" {
  description = "CIDR autorizado para SSH puerto 22 (ejemplo: TU_IP/32). Nunca usar 0.0.0.0/0 en producción."
  type        = string

  validation {
    condition     = can(cidrhost(var.admin_ssh_cidr, 0)) && var.admin_ssh_cidr != "0.0.0.0/0"
    error_message = "admin_ssh_cidr debe ser un CIDR IPv4 válido y no puede ser 0.0.0.0/0."
  }
}

variable "ssh_public_key" {
  description = "Contenido de la llave pública SSH (ej. ssh-ed25519 AAAA...)."
  type        = string
  sensitive   = false
}
