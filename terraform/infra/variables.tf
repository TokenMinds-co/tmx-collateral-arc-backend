variable "db_name" {
  description = "The name of the database"
  type        = string
}

variable "db_username" {
  description = "The username for the RDS instance"
  type        = string
}

variable "db_password" {
  description = "The password for the RDS instance"
  type        = string
}

variable "fingerprint" {
  description = "The fingerprint value for the backend application"
  type        = string
}

variable "project_name" {
  description = "The name of the project"
  type        = string
}

# Network Configuration Variables for ISO 27001 Compliance
variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "List of availability zones for multi-AZ deployment"
  type        = list(string)
  default     = ["ap-southeast-1a", "ap-southeast-1b"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets (edge tier)"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
}

variable "private_app_subnet_cidrs" {
  description = "CIDR blocks for private application tier subnets"
  type        = list(string)
  default     = ["10.0.11.0/24", "10.0.12.0/24"]
}

variable "private_data_subnet_cidrs" {
  description = "CIDR blocks for private data tier subnets (isolated)"
  type        = list(string)
  default     = ["10.0.21.0/24", "10.0.22.0/24"]
}

variable "allowed_admin_cidrs" {
  description = "CIDR blocks allowed for administrative access (bastion, VPN)"
  type        = list(string)
  default     = [] # Populate with your office/VPN IPs
}

variable "environment" {
  description = "Environment name (dev, test, staging, prod)"
  type        = string
  default     = "development"
}