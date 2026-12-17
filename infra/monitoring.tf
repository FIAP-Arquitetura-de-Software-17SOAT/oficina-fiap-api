variable "enable_monitoring_storage" {
  description = "Install EBS CSI and Pod Identity for monitoring PVCs. Opt-in; volumes incur AWS charges."
  type        = bool
  default     = false
}

resource "aws_iam_role" "monitoring_ebs_csi" {
  count = var.enable_monitoring_storage ? 1 : 0
  name  = "${var.project_name}-monitoring-ebs-csi"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "pods.eks.amazonaws.com" }
      Action    = ["sts:AssumeRole", "sts:TagSession"]
    }]
  })
}

resource "aws_iam_role_policy_attachment" "monitoring_ebs_csi" {
  count      = var.enable_monitoring_storage ? 1 : 0
  role       = aws_iam_role.monitoring_ebs_csi[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonEBSCSIDriverPolicy"
}

resource "aws_eks_addon" "monitoring_ebs_csi" {
  count        = var.enable_monitoring_storage ? 1 : 0
  cluster_name = module.eks.cluster_name
  addon_name   = "aws-ebs-csi-driver"
}

resource "aws_eks_pod_identity_association" "monitoring_ebs_csi" {
  count           = var.enable_monitoring_storage ? 1 : 0
  cluster_name    = module.eks.cluster_name
  namespace       = "kube-system"
  service_account = "ebs-csi-controller-sa"
  role_arn        = aws_iam_role.monitoring_ebs_csi[0].arn
  depends_on      = [aws_iam_role_policy_attachment.monitoring_ebs_csi]
}
