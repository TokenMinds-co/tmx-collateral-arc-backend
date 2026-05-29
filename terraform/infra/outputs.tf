output "rds_instance_endpoint" {
  description = "The endpoint of the RDS instance"
  value       = aws_db_instance.backend_db.endpoint
}

output "ecr_repository_url" {
  description = "The URL of the ECR repository for the backend application"
  value       = aws_ecr_repository.backend-app.repository_url
}

output "app_runner_ecr_access_role_arn" {
  description = "The ARN of the IAM role for App Runner to access ECR"
  value       = data.aws_iam_role.app_runner_ecr_access.arn
}

output "secrets_manager_arn" {
  value = aws_secretsmanager_secret.backend_app_secrets.arn
}

output "kms_key_arn" {
  description = "The ARN of the KMS key used for encrypting ECR and Secrets Manager"
  value       = aws_kms_key.backend_master_key.arn
}

#============================================================================
# NETWORK OUTPUTS (ISO 27001 Documentation)
#============================================================================

output "vpc_id" {
  description = "VPC ID for network segmentation"
  value       = aws_vpc.main.id
}

output "vpc_cidr" {
  description = "VPC CIDR block"
  value       = aws_vpc.main.cidr_block
}

output "public_subnet_ids" {
  description = "Public subnet IDs (Edge tier)"
  value       = aws_subnet.public[*].id
}

output "private_app_subnet_ids" {
  description = "Private application tier subnet IDs"
  value       = aws_subnet.private_app[*].id
}

output "private_data_subnet_ids" {
  description = "Private data tier subnet IDs (isolated)"
  value       = aws_subnet.private_data[*].id
}

output "rds_security_group_id" {
  description = "Security group ID for RDS (data tier)"
  value       = aws_security_group.rds.id
}

output "app_runner_security_group_id" {
  description = "Security group ID for App Runner (application tier)"
  value       = aws_security_group.app_runner.id
}

output "vpc_connector_arn" {
  description = "ARN of App Runner VPC Connector"
  value       = aws_apprunner_vpc_connector.main.arn
}

output "app_runner_observability_config_arn" {
  description = "ARN of App Runner observability configuration"
  value       = aws_apprunner_observability_configuration.main.arn
}

output "app_runner_logs_bucket_name" {
  description = "Name of the S3 bucket storing App Runner logs"
  value       = aws_s3_bucket.app_runner_logs.id
}

output "app_runner_logs_bucket_arn" {
  description = "ARN of the S3 bucket storing App Runner logs"
  value       = aws_s3_bucket.app_runner_logs.arn
}

output "cloudwatch_log_group_name" {
  description = "CloudWatch Log Group name for App Runner"
  value       = aws_cloudwatch_log_group.app_runner.name
}

output "firehose_delivery_stream_name" {
  description = "Kinesis Firehose delivery stream name for logs"
  value       = aws_kinesis_firehose_delivery_stream.app_runner_logs.name
}

output "network_segmentation_summary" {
  description = "Summary of network segmentation for ISO 27001 compliance"
  value = {
    vpc_id = aws_vpc.main.id
    tiers = {
      edge = {
        subnets         = aws_subnet.public[*].id
        internet_access = "Yes - via Internet Gateway"
        purpose         = "NAT Gateway, potential bastion hosts"
      }
      application = {
        subnets         = aws_subnet.private_app[*].id
        internet_access = "Outbound only - via NAT Gateway"
        purpose         = "App Runner workloads, VPC connector"
        access_to       = "Data tier (PostgreSQL 5432), VPC endpoints (HTTPS 443)"
      }
      data = {
        subnets         = aws_subnet.private_data[*].id
        internet_access = "None - fully isolated"
        purpose         = "RDS PostgreSQL database"
        access_from     = "Application tier only (PostgreSQL 5432)"
      }
    }
    controls = {
      security_groups = "Least-privilege rules between tiers"
      nacls           = "Subnet-level additional protection"
      vpc_endpoints   = "Private AWS service access (Secrets Manager, ECR, S3)"
      encryption      = "KMS encryption for data at rest and in transit"
    }
  }
}