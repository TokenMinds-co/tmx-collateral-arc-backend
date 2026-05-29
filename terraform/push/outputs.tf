output "app_runner_service_url" {
  value = aws_apprunner_service.backend_service.service_url
}