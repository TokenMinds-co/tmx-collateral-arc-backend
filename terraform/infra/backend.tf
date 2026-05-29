# Backend configuration - uncomment after bootstrap is complete
terraform {
  backend "s3" {
    bucket       = "terraform-state-360143718047"
    key          = "devs-template-nestjs-backend/infra-terraform.tfstate"
    region       = "ap-southeast-1"
    use_lockfile = true
    encrypt      = true
  }
}