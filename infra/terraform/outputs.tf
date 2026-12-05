output "elastic_ip" {
  description = "IP fija pública (Elastic IP) para apuntar agrodiagnostico.tech y www en Cloudflare."
  value       = aws_eip.app.public_ip
}

output "instance_id" {
  description = "ID de la instancia EC2."
  value       = aws_instance.app.id
}

output "availability_zone" {
  description = "Zona de disponibilidad donde corre la instancia."
  value       = aws_instance.app.availability_zone
}

output "ssh_command" {
  description = "Comando SSH para conectarse al servidor."
  value       = "ssh -i ~/.ssh/agrodiagnostico_prod ubuntu@${aws_eip.app.public_ip}"
}
