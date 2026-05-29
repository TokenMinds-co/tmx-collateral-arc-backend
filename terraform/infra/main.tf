provider "aws" {
  region = "ap-southeast-1"
}

data "aws_caller_identity" "current" {}

#============================================================================
# This section implements functional network segmentation with:
# - Public Tier (Edge): Internet-facing resources, NAT Gateway
# - Private App Tier: Application workloads (App Runner VPC connector)
# - Private Data Tier: Databases and sensitive data stores (isolated)
#============================================================================

# VPC - Main network boundary
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "${var.project_name}-vpc"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Internet Gateway for public subnet connectivity
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name        = "${var.project_name}-igw"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

#============================================================================
# PUBLIC SUBNETS (Edge Tier) - For NAT Gateway, potential bastion hosts
#============================================================================
resource "aws_subnet" "public" {
  count                   = length(var.public_subnet_cidrs)
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidrs[count.index]
  availability_zone       = var.availability_zones[count.index]
  map_public_ip_on_launch = true

  tags = {
    Name        = "${var.project_name}-public-subnet-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Elastic IP for NAT Gateway
resource "aws_eip" "nat" {
  count  = length(var.availability_zones)
  domain = "vpc"

  tags = {
    Name        = "${var.project_name}-nat-eip-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  depends_on = [aws_internet_gateway.main]
}

# NAT Gateway for private subnets to access internet
resource "aws_nat_gateway" "main" {
  count         = length(var.availability_zones)
  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = aws_subnet.public[count.index].id

  tags = {
    Name        = "${var.project_name}-nat-gw-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  depends_on = [aws_internet_gateway.main]
}

# Route table for public subnets
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name        = "${var.project_name}-public-rt"
    Environment = var.environment
    ManagedBy   = "terraform"
    Tier        = "public-edge"
  }
}

# Associate public subnets with public route table
resource "aws_route_table_association" "public" {
  count          = length(var.public_subnet_cidrs)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

#============================================================================
# PRIVATE APPLICATION TIER SUBNETS - For App Runner, application workloads
#============================================================================
resource "aws_subnet" "private_app" {
  count             = length(var.private_app_subnet_cidrs)
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.private_app_subnet_cidrs[count.index]
  availability_zone = var.availability_zones[count.index]

  tags = {
    Name        = "${var.project_name}-private-app-subnet-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Route table for private app subnets (with NAT Gateway for outbound)
resource "aws_route_table" "private_app" {
  count  = length(var.availability_zones)
  vpc_id = aws_vpc.main.id

  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.main[count.index].id
  }

  tags = {
    Name        = "${var.project_name}-private-app-rt-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
    Tier        = "application"
  }
}

# Associate private app subnets with their route tables
resource "aws_route_table_association" "private_app" {
  count          = length(var.private_app_subnet_cidrs)
  subnet_id      = aws_subnet.private_app[count.index].id
  route_table_id = aws_route_table.private_app[count.index].id
}

#============================================================================
# PRIVATE DATA TIER SUBNETS (Isolated) - For RDS, sensitive data
#============================================================================
resource "aws_subnet" "private_data" {
  count             = length(var.private_data_subnet_cidrs)
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.private_data_subnet_cidrs[count.index]
  availability_zone = var.availability_zones[count.index]

  tags = {
    Name        = "${var.project_name}-private-data-subnet-${count.index + 1}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Route table for private data subnets (NO internet access, fully isolated)
resource "aws_route_table" "private_data" {
  vpc_id = aws_vpc.main.id

  # No routes to internet - fully isolated tier
  tags = {
    Name        = "${var.project_name}-private-data-rt"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Associate private data subnets with data route table
resource "aws_route_table_association" "private_data" {
  count          = length(var.private_data_subnet_cidrs)
  subnet_id      = aws_subnet.private_data[count.index].id
  route_table_id = aws_route_table.private_data.id
}

# Use existing IAM Role for App Runner to access ECR
# This role should already exist with the necessary permissions
data "aws_iam_role" "app_runner_ecr_access" {
  name = "oidc_devs_template_nestjs_backend"
}

# Use existing IAM User for application deployment (Testing from local machine)
data "aws_iam_user" "app_deployer" {
  user_name = "app-deployer"
}

#============================================================================
# SECURITY GROUPS (ISO 27001 A.13.1 - Traffic Control)
#============================================================================
# Security groups implement least-privilege access control between tiers

# Security Group for RDS (Data Tier)
# ONLY allows PostgreSQL traffic from Application tier
resource "aws_security_group" "rds" {
  name        = "${var.project_name}-rds-sg"
  description = "Security group for RDS database - only accessible from app tier"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name        = "${var.project_name}-rds-sg"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Ingress: Allow PostgreSQL (5432) ONLY from App Runner security group
resource "aws_vpc_security_group_ingress_rule" "rds_from_app" {
  security_group_id            = aws_security_group.rds.id
  referenced_security_group_id = aws_security_group.app_runner.id
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
  description                  = "Allow PostgreSQL from App tier only"

  tags = {
    Name     = "rds-from-app-tier"
  }
}

# Egress: RDS doesn't need outbound (default deny)
resource "aws_vpc_security_group_egress_rule" "rds_no_egress" {
  security_group_id = aws_security_group.rds.id
  cidr_ipv4         = "127.0.0.1/32"
  ip_protocol       = "-1"
  description       = "Deny all egress (data tier isolation)"
}

# Security Group for App Runner VPC Connector (Application Tier)
resource "aws_security_group" "app_runner" {
  name        = "${var.project_name}-apprunner-sg"
  description = "Security group for App Runner VPC connector"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name        = "${var.project_name}-apprunner-sg"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Ingress: App Runner receives traffic from AWS service network (managed by AWS)
# No explicit ingress needed as App Runner manages this

# Egress: Allow HTTPS to VPC endpoints and Secrets Manager
resource "aws_vpc_security_group_egress_rule" "app_runner_to_secrets" {
  security_group_id            = aws_security_group.app_runner.id
  referenced_security_group_id = aws_security_group.vpc_endpoints.id
  from_port                    = 443
  to_port                      = 443
  ip_protocol                  = "tcp"
  description                  = "Allow HTTPS to VPC endpoints"
}

# Egress: Allow PostgreSQL to RDS
resource "aws_vpc_security_group_egress_rule" "app_runner_to_rds" {
  security_group_id            = aws_security_group.app_runner.id
  referenced_security_group_id = aws_security_group.rds.id
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
  description                  = "Allow PostgreSQL to data tier"
}

# Egress: Allow HTTPS to internet for external API calls (via NAT)
resource "aws_vpc_security_group_egress_rule" "app_runner_to_internet" {
  security_group_id = aws_security_group.app_runner.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
  description       = "Allow HTTPS to internet for external services"
}

# Security Group for VPC Endpoints
resource "aws_security_group" "vpc_endpoints" {
  name        = "${var.project_name}-vpc-endpoints-sg"
  description = "Security group for VPC endpoints (Secrets Manager, ECR)"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name        = "${var.project_name}-vpc-endpoints-sg"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Ingress: Allow HTTPS from app tier
resource "aws_vpc_security_group_ingress_rule" "vpc_endpoints_from_app" {
  security_group_id            = aws_security_group.vpc_endpoints.id
  referenced_security_group_id = aws_security_group.app_runner.id
  from_port                    = 443
  to_port                      = 443
  ip_protocol                  = "tcp"
  description                  = "Allow HTTPS from app tier"
}

# Egress: Not needed for interface endpoints
resource "aws_vpc_security_group_egress_rule" "vpc_endpoints_no_egress" {
  security_group_id = aws_security_group.vpc_endpoints.id
  cidr_ipv4         = "127.0.0.1/32"
  ip_protocol       = "-1"
  description       = "Deny all egress"
}






# KMS Key Policy for symmetric, encrypt/decrypt, single-region key
data "aws_iam_policy_document" "backend_kms_policy" {
  statement {
    sid    = "Allow access for Key Administrators"
    effect = "Allow"
    principals {
      type = "AWS"
      identifiers = [
        "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root",
        data.aws_iam_role.app_runner_ecr_access.arn,
        data.aws_iam_user.app_deployer.arn
      ]
    }
    actions = [
      "kms:Create*",
      "kms:Describe*",
      "kms:Enable*",
      "kms:List*",
      "kms:PutKeyPolicy",
      "kms:Put*",
      "kms:Update*",
      "kms:Revoke*",
      "kms:Disable*",
      "kms:Get*",
      "kms:Delete*",
      "kms:ScheduleKeyDeletion",
      "kms:CancelKeyDeletion"
    ]
    resources = ["*"]
  }

  statement {
    sid    = "Allow use of the key"
    effect = "Allow"
    principals {
      type = "AWS"
      identifiers = [
        data.aws_iam_role.app_runner_ecr_access.arn,
        data.aws_iam_user.app_deployer.arn
      ]
    }
    actions = [
      "kms:DescribeKey",
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*"
    ]
    resources = ["*"]
  }

  # Allow RDS to use the key for encryption/decryption when called from this account
  statement {
    sid    = "Allow access through RDS for principals authorized to use RDS"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["rds.amazonaws.com"]
    }
    actions = [
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*",
      "kms:CreateGrant",
      "kms:ListGrants",
      "kms:DescribeKey"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["rds.ap-southeast-1.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  # 1) Secrets Manager cryptographic use (NO GrantIsForAWSResource here)
  statement {
    sid    = "AllowSecretsManagerCryptoOpsInThisAccount"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["secretsmanager.amazonaws.com"]
    }

    actions = [
      "kms:DescribeKey",
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*"
    ]

    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }

    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["secretsmanager.ap-southeast-1.amazonaws.com"]
    }
  }

  # 2) Secrets Manager grant creation (GrantIsForAWSResource ONLY here)
  statement {
    sid    = "AllowSecretsManagerCreateGrantInThisAccount"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["secretsmanager.amazonaws.com"]
    }

    actions   = ["kms:CreateGrant"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }

    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["secretsmanager.ap-southeast-1.amazonaws.com"]
    }

    condition {
      test     = "Bool"
      variable = "kms:GrantIsForAWSResource"
      values   = ["true"]
    }
  }


  # Allow ECR to use the key when storing images (regional ECR service)
  statement {
    sid    = "Allow access through ECR for principals authorized to use ECR"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["ecr.amazonaws.com"]
    }
    actions = [
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*",
      "kms:CreateGrant",
      "kms:ListGrants",
      "kms:DescribeKey"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["ecr.ap-southeast-1.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  # Allow App Runner to use the key when configured with KMS (regional App Runner service)
  statement {
    sid    = "Allow access through AppRunner for principals authorized to use App Runner"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["apprunner.amazonaws.com"]
    }
    actions = [
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*",
      "kms:CreateGrant",
      "kms:ListGrants",
      "kms:DescribeKey"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["apprunner.ap-southeast-1.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  # Allow CloudWatch Logs to use the key for log encryption
  statement {
    sid    = "Allow CloudWatch Logs to use the key"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["logs.amazonaws.com"]
    }
    actions = [
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*",
      "kms:CreateGrant",
      "kms:DescribeKey"
    ]
    resources = ["*"]
    condition {
      test     = "ArnLike"
      variable = "kms:EncryptionContext:aws:logs:arn"
      values   = ["arn:aws:logs:ap-southeast-1:${data.aws_caller_identity.current.account_id}:log-group:*"]
    }
  }

  # Allow Kinesis Firehose to use the key
  statement {
    sid    = "Allow Kinesis Firehose to use the key"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["firehose.amazonaws.com"]
    }
    actions = [
      "kms:Decrypt",
      "kms:GenerateDataKey"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["firehose.ap-southeast-1.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  # Allow Firehose IAM role to use KMS when writing to S3 with SSE-KMS
  statement {
    sid    = "Allow Firehose Role to use KMS for S3 encryption"
    effect = "Allow"
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/${var.project_name}-firehose-logs-role"]
    }
    actions = [
      "kms:Decrypt",
      "kms:Encrypt",
      "kms:GenerateDataKey",
      "kms:DescribeKey"
    ]
    resources = ["*"]
  }

  # Allow S3 to use the key for server-side encryption
  statement {
    sid    = "Allow S3 to use the key"
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["s3.amazonaws.com"]
    }
    actions = [
      "kms:Decrypt",
      "kms:GenerateDataKey"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["s3.ap-southeast-1.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:CallerAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_kms_key" "backend_master_key" {
  description              = "KMS Key for encrypting backend resources"
  deletion_window_in_days  = 7
  enable_key_rotation      = true
  key_usage                = "ENCRYPT_DECRYPT"
  customer_master_key_spec = "SYMMETRIC_DEFAULT"
  multi_region             = false
  policy                   = data.aws_iam_policy_document.backend_kms_policy.json
  region                   = "ap-southeast-1"
  tags = {
    Name        = "Backend KMS Key"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Create an alias for easier referencing of the key
resource "aws_kms_alias" "backend_master_alias" {
  name = "alias/${var.project_name}-a1"
  # name          = "alias/${var.project_name}-backend-key"
  target_key_id = aws_kms_key.backend_master_key.key_id
}

#============================================================================
# RDS DATABASE (Private Data Tier)
#============================================================================
# RDS placed in isolated data tier subnets with NO public access

# DB Subnet Group for RDS (spans multiple AZs in data tier)
resource "aws_db_subnet_group" "backend" {
  name       = "${var.project_name}-db-subnet-group"
  subnet_ids = aws_subnet.private_data[*].id

  tags = {
    Name        = "${var.project_name}-db-subnet-group"
    Environment = var.environment
    ManagedBy   = "terraform"
    Tier        = "data"
  }
}

# RDS Instance for Backend Database
resource "aws_db_instance" "backend_db" {
  allocated_storage    = 20
  storage_type         = "gp2"
  engine               = "postgres"
  engine_version       = "17.6"
  instance_class       = "db.t3.micro"
  db_name              = var.db_name
  username             = var.db_username
  password             = var.db_password
  multi_az             = false
  identifier           = "db-${var.project_name}-instance"
  storage_encrypted    = true
  kms_key_id           = aws_kms_key.backend_master_key.arn
  skip_final_snapshot  = true
  parameter_group_name = "default.postgres17"

  # CRITICAL: Database is NOT publicly accessible (ISO 27001 requirement)
  publicly_accessible = false

  # Place in private data tier
  db_subnet_group_name   = aws_db_subnet_group.backend.name
  vpc_security_group_ids = [aws_security_group.rds.id]

  tags = {
    Name        = "Backend RDS Instance"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

#============================================================================
# VPC ENDPOINTS (AWS PrivateLink)
#============================================================================
# VPC endpoints allow private connectivity to AWS services without internet

# VPC Endpoint for Secrets Manager (Interface endpoint)
resource "aws_vpc_endpoint" "secrets_manager" {
  vpc_id              = aws_vpc.main.id
  service_name        = "com.amazonaws.ap-southeast-1.secretsmanager"
  vpc_endpoint_type   = "Interface"
  subnet_ids          = aws_subnet.private_app[*].id
  security_group_ids  = [aws_security_group.vpc_endpoints.id]
  private_dns_enabled = true

  tags = {
    Name        = "${var.project_name}-secretsmanager-endpoint"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# VPC Endpoint for ECR API (Interface endpoint)
resource "aws_vpc_endpoint" "ecr_api" {
  vpc_id              = aws_vpc.main.id
  service_name        = "com.amazonaws.ap-southeast-1.ecr.api"
  vpc_endpoint_type   = "Interface"
  subnet_ids          = aws_subnet.private_app[*].id
  security_group_ids  = [aws_security_group.vpc_endpoints.id]
  private_dns_enabled = true

  tags = {
    Name        = "${var.project_name}-ecr-api-endpoint"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# VPC Endpoint for ECR Docker (Interface endpoint)
resource "aws_vpc_endpoint" "ecr_dkr" {
  vpc_id              = aws_vpc.main.id
  service_name        = "com.amazonaws.ap-southeast-1.ecr.dkr"
  vpc_endpoint_type   = "Interface"
  subnet_ids          = aws_subnet.private_app[*].id
  security_group_ids  = [aws_security_group.vpc_endpoints.id]
  private_dns_enabled = true

  tags = {
    Name        = "${var.project_name}-ecr-dkr-endpoint"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# VPC Endpoint for S3 (Gateway endpoint - for ECR image layers)
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.ap-southeast-1.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = concat(aws_route_table.private_app[*].id, [aws_route_table.private_data.id])

  tags = {
    Name        = "${var.project_name}-s3-endpoint"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

#============================================================================
# APP RUNNER VPC CONNECTOR
#============================================================================
# Connects App Runner to VPC for private resource access

resource "aws_apprunner_vpc_connector" "main" {
  vpc_connector_name = "${var.project_name}-vpc-c"
  subnets            = aws_subnet.private_app[*].id
  security_groups    = [aws_security_group.app_runner.id]

  tags = {
    Name        = "${var.project_name}-apprunner-vpc-connector"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

#============================================================================
# APP RUNNER OBSERVABILITY CONFIGURATION
#============================================================================

resource "aws_apprunner_observability_configuration" "main" {
  observability_configuration_name = "nestjs-backend-obs-config"

  trace_configuration {
    vendor = "AWSXRAY"
  }

  tags = {
    Name        = "${var.project_name}-observability-config"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# ECR Repository for Backend Application
resource "aws_ecr_repository" "backend-app" {
  name                 = "${var.project_name}-repository"
  image_tag_mutability = "MUTABLE"
  force_delete         = true
  encryption_configuration {
    encryption_type = "KMS"
    kms_key         = aws_kms_key.backend_master_key.arn
  }
  image_scanning_configuration {
    scan_on_push = true
  }
  tags = {
    Name        = "Backend App ECR Repository"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# ECR Lifecycle Policy to Retain Only Latest 10 Images
resource "aws_ecr_lifecycle_policy" "backend_app_policy" {
  repository = aws_ecr_repository.backend-app.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Retain only the latest 10 images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 10
        }
        action = {
          type = "expire"
        }
      }
    ]
  })
}

#============================================================================
# S3 BUCKET FOR APP RUNNER LOGS
#============================================================================
# S3 bucket to store App Runner logs with 3-month retention policy

resource "aws_s3_bucket" "app_runner_logs" {
  bucket        = "${var.project_name}-apprunner-logs-${data.aws_caller_identity.current.account_id}"
  force_destroy = true

  tags = {
    Name        = "${var.project_name}-apprunner-logs"
    Environment = var.environment
    ManagedBy   = "terraform"
    Purpose     = "App Runner CloudWatch Logs Storage"
  }
}

# Enable versioning for log bucket
resource "aws_s3_bucket_versioning" "app_runner_logs" {
  bucket = aws_s3_bucket.app_runner_logs.id
  versioning_configuration {
    status = "Enabled"
  }
}

# Server-side encryption with KMS
resource "aws_s3_bucket_server_side_encryption_configuration" "app_runner_logs" {
  bucket = aws_s3_bucket.app_runner_logs.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.backend_master_key.arn
    }
    bucket_key_enabled = true
  }
}

# Block public access
resource "aws_s3_bucket_public_access_block" "app_runner_logs" {
  bucket = aws_s3_bucket.app_runner_logs.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Lifecycle policy - 3 months retention
resource "aws_s3_bucket_lifecycle_configuration" "app_runner_logs" {
  bucket = aws_s3_bucket.app_runner_logs.id

  rule {
    id     = "delete-old-logs"
    status = "Enabled"

    expiration {
      days = 90  # 3 months
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

# Bucket policy to allow Kinesis Firehose to write logs
resource "aws_s3_bucket_policy" "app_runner_logs" {
  bucket = aws_s3_bucket.app_runner_logs.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowFirehoseWrite"
        Effect = "Allow"
        Principal = {
          Service = "firehose.amazonaws.com"
        }
        Action = [
          "s3:PutObject",
          "s3:PutObjectAcl"
        ]
        Resource = "${aws_s3_bucket.app_runner_logs.arn}/*"
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = data.aws_caller_identity.current.account_id
          }
        }
      },
      {
        Sid    = "AllowFirehoseListBucket"
        Effect = "Allow"
        Principal = {
          Service = "firehose.amazonaws.com"
        }
        Action = [
          "s3:GetBucketLocation",
          "s3:ListBucket"
        ]
        Resource = aws_s3_bucket.app_runner_logs.arn
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = data.aws_caller_identity.current.account_id
          }
        }
      }
    ]
  })
}

#============================================================================
# IAM ROLE FOR KINESIS FIREHOSE
#============================================================================

resource "aws_iam_role" "firehose_logs_role" {
  name = "${var.project_name}-firehose-logs-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "firehose.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Name        = "${var.project_name}-firehose-logs-role"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_iam_role_policy" "firehose_logs_policy" {
  name = "${var.project_name}-firehose-logs-policy"
  role = aws_iam_role.firehose_logs_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:PutObject",
          "s3:PutObjectAcl",
          "s3:GetBucketLocation",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.app_runner_logs.arn,
          "${aws_s3_bucket.app_runner_logs.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey"
        ]
        Resource = aws_kms_key.backend_master_key.arn
      },
      {
        Effect = "Allow"
        Action = [
          "logs:PutLogEvents",
          "logs:ListTagsForResource"
        ]
        Resource = "arn:aws:logs:ap-southeast-1:${data.aws_caller_identity.current.account_id}:log-group:/aws/kinesisfirehose/*:log-stream:*"
      }
    ]
  })
}

#============================================================================
# KINESIS FIREHOSE FOR LOG STREAMING
#============================================================================

resource "aws_kinesis_firehose_delivery_stream" "app_runner_logs" {
  name        = "${var.project_name}-apprunner-logs-stream"
  destination = "extended_s3"

  extended_s3_configuration {
    role_arn   = aws_iam_role.firehose_logs_role.arn
    bucket_arn = aws_s3_bucket.app_runner_logs.arn
    prefix     = "logs/year=!{timestamp:yyyy}/month=!{timestamp:MM}/day=!{timestamp:dd}/"
    error_output_prefix = "errors/year=!{timestamp:yyyy}/month=!{timestamp:MM}/day=!{timestamp:dd}/!{firehose:error-output-type}/"

    compression_format = "GZIP"

    cloudwatch_logging_options {
      enabled         = true
      log_group_name  = "/aws/kinesisfirehose/${var.project_name}-apprunner-logs"
      log_stream_name = "S3Delivery"
    }
  }

  tags = {
    Name        = "${var.project_name}-apprunner-logs-stream"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# CloudWatch Log Group for Firehose errors
resource "aws_cloudwatch_log_group" "firehose_logs" {
  name              = "/aws/kinesisfirehose/${var.project_name}-apprunner-logs"
  retention_in_days = 7
  kms_key_id        = aws_kms_key.backend_master_key.arn

  tags = {
    Name        = "Firehose Logs"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_cloudwatch_log_stream" "firehose_s3_delivery" {
  name           = "S3Delivery"
  log_group_name = aws_cloudwatch_log_group.firehose_logs.name
}

#============================================================================
# CLOUDWATCH LOGS FOR APP RUNNER
#============================================================================

# CloudWatch Log Group for App Runner service logs
resource "aws_cloudwatch_log_group" "app_runner" {
  name              = "/aws/apprunner/${var.project_name}-service"
  retention_in_days = 7  # Keep in CloudWatch for 7 days, long-term storage in S3
  kms_key_id        = aws_kms_key.backend_master_key.arn

  tags = {
    Name        = "App Runner Service Logs"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# IAM Role for CloudWatch Logs to write to Kinesis Firehose
resource "aws_iam_role" "cloudwatch_to_firehose" {
  name = "${var.project_name}-cloudwatch-to-firehose-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "logs.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Name        = "${var.project_name}-cloudwatch-to-firehose"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_iam_role_policy" "cloudwatch_to_firehose_policy" {
  name = "${var.project_name}-cloudwatch-to-firehose-policy"
  role = aws_iam_role.cloudwatch_to_firehose.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "firehose:PutRecord",
          "firehose:PutRecordBatch"
        ]
        Resource = aws_kinesis_firehose_delivery_stream.app_runner_logs.arn
      }
    ]
  })
}

# CloudWatch Logs Subscription Filter to send logs to Kinesis Firehose
resource "aws_cloudwatch_log_subscription_filter" "app_runner_to_firehose" {
  name            = "${var.project_name}-apprunner-to-s3"
  log_group_name  = aws_cloudwatch_log_group.app_runner.name
  filter_pattern  = ""  # Empty pattern means all logs
  destination_arn = aws_kinesis_firehose_delivery_stream.app_runner_logs.arn
  role_arn        = aws_iam_role.cloudwatch_to_firehose.arn

  depends_on = [
    aws_iam_role_policy.cloudwatch_to_firehose_policy
  ]
}

# Secret Manager for Backend Application Secrets
resource "aws_secretsmanager_secret" "backend_app_secrets" {
  name        = "${var.project_name}-1c"
  description = "Secrets for the backend application"
  kms_key_id  = aws_kms_key.backend_master_key.arn
  tags = {
    Name        = "Backend App Secrets"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# Secret Version to Store Initial Secrets
resource "aws_secretsmanager_secret_version" "backend_app_secrets_version" {
  secret_id = aws_secretsmanager_secret.backend_app_secrets.id
  secret_string = jsonencode({
    DATABASE_URL = "postgresql://${var.db_username}:${var.db_password}@${aws_db_instance.backend_db.endpoint}/${var.db_name}?sslmode=require"
    FINGERPRINT  = "${var.fingerprint}"
  })
}