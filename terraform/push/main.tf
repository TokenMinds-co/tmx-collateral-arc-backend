provider "aws" {
  region = "ap-southeast-1"
}

# Get ECR, KMS, and IAM role information from infra state
data "terraform_remote_state" "infra_state" {
  backend = "s3"

  config = {
    bucket = "terraform-state-360143718047"
    key    = "devs-template-nestjs-backend/infra-terraform.tfstate"
    region = "ap-southeast-1"
  }
}

# App Runner Service for Backend Application
resource "aws_apprunner_service" "backend_service" {
  service_name = "app-runner-${var.project_name}"

  source_configuration {
    authentication_configuration {
      access_role_arn = data.terraform_remote_state.infra_state.outputs.app_runner_ecr_access_role_arn
    }
    image_repository {
      image_identifier      = "${data.terraform_remote_state.infra_state.outputs.ecr_repository_url}:latest"
      image_repository_type = "ECR"
      image_configuration {
        port = "3000"
        runtime_environment_variables = {
          NODE_ENV = "production"
          # Disable TLS certificate validation for RDS self-signed certificates
          # For production, download and use RDS CA bundle instead
          NODE_TLS_REJECT_UNAUTHORIZED = "0"
        }
        runtime_environment_secrets = {
          DATABASE_URL = "${data.terraform_remote_state.infra_state.outputs.secrets_manager_arn}:DATABASE_URL::"
          FINGERPRINT  = "${data.terraform_remote_state.infra_state.outputs.secrets_manager_arn}:FINGERPRINT::"
        }
      }
    }
    auto_deployments_enabled = false
  }

  # Enable CloudWatch Logs - logs will be streamed to S3 via Kinesis Firehose
  observability_configuration {
    observability_enabled = true
    observability_configuration_arn = data.terraform_remote_state.infra_state.outputs.app_runner_observability_config_arn
  }

  # VPC configuration for private resource access (ISO 27001 A.13.1)
  network_configuration {
    egress_configuration {
      egress_type       = "VPC"
      vpc_connector_arn = data.terraform_remote_state.infra_state.outputs.vpc_connector_arn
    }
  }

  instance_configuration {
    cpu               = "256" # 0.25 vCPU
    memory            = "512" # 0.5 GB
    instance_role_arn = data.terraform_remote_state.infra_state.outputs.app_runner_ecr_access_role_arn
  }

  health_check_configuration {
    protocol            = "HTTP"
    path                = "/health"
    interval            = 10
    timeout             = 5
    healthy_threshold   = 1
    unhealthy_threshold = 3
  }

  encryption_configuration {
    kms_key = data.terraform_remote_state.infra_state.outputs.kms_key_arn
  }

  tags = {
    Name        = "Backend App Runner Service"
    Environment = "development"
    ManagedBy   = "terraform"
    ISO27001    = "A.13.1-app-in-vpc"
  }
}