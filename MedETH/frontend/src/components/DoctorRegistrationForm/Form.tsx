// @ts-nocheck comment
import { useState, useRef } from "react";
import { ethers } from "ethers";
import doctorsideabi from "../../utils/abis/doctorsideabi.json";
import {
  Progress,
  Text,
  Stack,
  chakra,
  Icon,
  VisuallyHidden,
  Box,
  ButtonGroup,
  Button,
  Heading,
  Flex,
  FormControl,
  GridItem,
  FormLabel,
  Input,
  Select,
  SimpleGrid,
  InputLeftAddon,
  InputGroup,
  Textarea,
  FormHelperText,
  InputRightElement,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  Center,
} from "@chakra-ui/react";

import { useToast } from "@chakra-ui/react";
import {
  isSensitiveUploadsEnabled,
  SENSITIVE_UPLOAD_DISABLED_MESSAGE,
} from "@/lib/security/uploadGuard";
import Spinner from "@/components/Spinner/Spinner";
import { encryptAndUploadToIpfs } from "@/lib/crypto/encryptedIpfs";

const Form1 = ({ getName, getAge, getProfile }) => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [ipfsUrl, setIpfsUrl] = useState("");

  const progressCallback = (progressData) => {
    let percentageDone =
      100 - (progressData?.total / progressData?.uploaded)?.toFixed(2);
    console.log(percentageDone);
  };

  const uploadFile = async (files: FileList | null) => {
    if (!isSensitiveUploadsEnabled()) {
      toast({
        title: "Upload Blocked",
        description: SENSITIVE_UPLOAD_DISABLED_MESSAGE,
        status: "warning",
        duration: 4000,
        isClosable: true,
        position: "top-right",
      });
      return;
    }
    const selectedFile = files?.[0];
    if (!selectedFile) return;
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      const encryptedRef = await encryptAndUploadToIpfs(selectedFile, [accounts[0]]);
      setIpfsUrl(JSON.stringify(encryptedRef));
      toast({
        title: "Encrypted Display Image Uploaded",
        description: "Encrypted client-side before IPFS upload.",
        status: "success",
        duration: 2000,
        isClosable: true,
        position: "top-right",
      });
    } catch (err: any) {
      toast({
        title: "Encrypted Upload Failed",
        description: err?.message || "Could not encrypt and upload image.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top-right",
      });
    }
  };

  const handleName = (e) => {
    getName(e);
  };
  const handleAge = (e) => {
    getAge(e);
  };
  getProfile(ipfsUrl);
  const [show, setShow] = useState(false);
  const handleClick = () => setShow(!show);

  return (
    <>
      <Heading w="100%" textAlign={"center"} fontWeight="normal" mb="2%">
        Doctor Registration
      </Heading>

      <FormControl mr="5%">
        <FormLabel htmlFor="first-name" fontWeight={"normal"}>
          Name
        </FormLabel>
        <Input
          id="first-name"
          placeholder="Full name"
          onChange={(e) => handleName(e.target.value)}
        />
      </FormControl>

      <SimpleGrid>
        <FormControl mt="2%">
          <FormLabel
            fontWeight={"normal"}
            color="gray.700"
            _dark={{
              color: "gray.50",
            }}
          >
            Profile Image
          </FormLabel>

          <Input onChange={(e) => uploadFile(e.target.files)} type="file" />
        </FormControl>
      </SimpleGrid>
      <FormControl mr="5%" mt="2%">
        <FormLabel htmlFor="age" fontWeight={"normal"}>
          Years of Experience
        </FormLabel>
        <NumberInput
          step={1}
          defaultValue={5}
          min={1}
          onChange={(value) => handleAge(value)}
        >
          <NumberInputField />
          <NumberInputStepper>
            <NumberIncrementStepper />
            <NumberDecrementStepper />
          </NumberInputStepper>
        </NumberInput>
      </FormControl>
    </>
  );
};

const Form2 = ({ getAdhar, getSpec, getEmail }) => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [aadharImage, setAadharImage] = useState();
  const [ipfsUrl, setIpfsUrl] = useState("");

  const progressCallback = (progressData) => {
    let percentageDone =
      100 - (progressData?.total / progressData?.uploaded)?.toFixed(2);
    console.log(percentageDone);
  };

  const handleSpec = (e) => {
    getSpec(e);
  };
  const handleEmail = (e) => {
    getEmail(e);
  };

  getAdhar("");
  return (
    <SimpleGrid>
      <Heading w="100%" textAlign={"center"} fontWeight="normal" mb="2%">
        Doctor Registration
      </Heading>
      <FormControl mt="2%">
        <FormLabel htmlFor="email" fontWeight={"normal"}>
          Email address
        </FormLabel>
        <Input
          id="email"
          type="email"
          placeholder="doctor@gmail.com"
          autoComplete="email"
          onChange={(e) => handleEmail(e.target.value)}
        />
        <FormHelperText>We'll never share your email.</FormHelperText>
      </FormControl>

      <FormControl mt="2%">
        <FormLabel
          htmlFor="specialization"
          fontSize="sm"
          fontWeight="md"
          color="gray.700"
          _dark={{
            color: "gray.50",
          }}
        >
          You are specialized in?
        </FormLabel>
        <Select
          id="specialization"
          name="specialization"
          autoComplete="specialization"
          placeholder="Select option"
          focusBorderColor="brand.400"
          shadow="sm"
          size="sm"
          w="full"
          rounded="md"
          onChange={(e) => handleSpec(e.target.value)}
        >
          <option>Anesthesiology</option>
          <option>Cardiology</option>
          <option>Dermatology</option>
          <option>Emergency Medicine</option>
          <option>Endocrinology</option>
          <option>Family Medicine</option>
          <option>Gastroenterology</option>
          <option>General Surgery</option>
          <option>Hematology</option>
          <option>Internal Medicine</option>
          <option>Nephrology</option>
          <option>Neurology</option>
          <option>Obstetrics and Gynecology</option>
          <option>Oncology</option>
          <option>Ophthalmology</option>
          <option>Orthopedic Surgery</option>
          <option>Otolaryngology (ENT - Ear, Nose, and Throat)</option>
          <option>Pediatrics</option>
          <option>Plastic Surgery</option>
          <option>Psychiatry</option>
          <option>Pulmonology</option>
          <option>Radiology</option>
          <option>Rheumatology</option>
          <option>Urology</option>
          <option>Other</option>
        </Select>
      </FormControl>
    </SimpleGrid>
  );
};

const Form3 = ({ getDegree, getLicenseNo }) => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [displayImage, setDisplayImage] = useState();
  const [ipfsUrl, setIpfsUrl] = useState("");

  const progressCallback = (progressData) => {
    let percentageDone =
      100 - (progressData?.total / progressData?.uploaded)?.toFixed(2);
    console.log(percentageDone);
  };

  const uploadFile = async (files: FileList | null) => {
    if (!isSensitiveUploadsEnabled()) {
      toast({
        title: "Upload Blocked",
        description: SENSITIVE_UPLOAD_DISABLED_MESSAGE,
        status: "warning",
        duration: 4000,
        isClosable: true,
        position: "top-right",
      });
      return;
    }
    const selectedFile = files?.[0];
    if (!selectedFile) return;
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      const encryptedRef = await encryptAndUploadToIpfs(selectedFile, [accounts[0]]);
      setIpfsUrl(JSON.stringify(encryptedRef));
      toast({
        title: "Encrypted Degree Uploaded",
        description: "Encrypted client-side before IPFS upload.",
        status: "success",
        duration: 2000,
        isClosable: true,
        position: "top-right",
      });
    } catch (err: any) {
      toast({
        title: "Encrypted Upload Failed",
        description: err?.message || "Could not encrypt and upload degree.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top-right",
      });
    }
  };

  getDegree(ipfsUrl);

  const handleLicenseNo = (e) => {
    getLicenseNo(e);
  };

  return (
    <>
      <SimpleGrid>
        <Heading w="100%" textAlign={"center"} fontWeight="normal" mb="2%">
          Doctor Registration
        </Heading>

        <FormControl mt="2%">
          <FormLabel
            fontWeight={"normal"}
            color="gray.700"
            _dark={{
              color: "gray.50",
            }}
          >
            Upload Degree Certificate
          </FormLabel>

          <Input onChange={(e) => uploadFile(e.target.files)} type="file" />
        </FormControl>

        <FormControl mr="2%" mt="2%">
          <FormLabel htmlFor="license_number" fontWeight={"normal"}>
            License Number
          </FormLabel>
          <Input
            id="license_number"
            placeholder="000000"
            onChange={(e) => handleLicenseNo(e.target.value)}
          />
        </FormControl>
      </SimpleGrid>
    </>
  );
};

export default function Multistep() {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [progress, setProgress] = useState(33.33);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [profile, setProfile] = useState("");
  const [adhar, setAdhar] = useState("");
  const [spec, setSpec] = useState("");
  const [email, setEmail] = useState("");
  const [degree, setDegree] = useState("");
  const [licenseNo, setLicenseNo] = useState("");
  const [loader, setLoader] = useState(false);

  if (loader) {
    return (
      <>
        <Spinner />
        <Center>Encrypting and submitting registration...</Center>
      </>
    );
  }

  const handleSubmit = async () => {
    const data = { email: email };

    fetch("http://localhost:5000/register-doctor", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    })
      .then((response) => response.json())
      .then((data) => console.log(data))
      .catch((error) => console.error("Error:", error));

    if (window.ethereum._state.accounts?.length !== 0) {
      try {
        setLoader(true);
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const signer = provider.getSigner();
        const contract = new ethers.Contract(
          process.env.NEXT_PUBLIC_DOCTORSIDE_ADDRESS,
          doctorsideabi,
          signer
        );

        const accounts = await provider.listAccounts();

        const tx = await contract.createUser(
          name,
          "",
          licenseNo,
          age,
          email,
          spec,
          profile,
          degree,
          2
        );
        setLoader(false);
        toast({
          title: "Registration request sent",
          description: "Please wait for the transaction to be confirmed",
          status: "info",
          duration: 1000,
          isClosable: true,
          position: "top-right",
        });
      } catch (e) {
        console.log(e);
        setLoader(false);
        toast({
          title: "Get MediToken to register",
          description: "Atleast 1 MediToken is required to register",
          status: "error",
          duration: 1000,
          isClosable: true,
          position: "top-right",
        });
      }
    }
  };
  return (
    <>
      <Box
        borderWidth="1px"
        rounded="lg"
        shadow="1px 1px 3px rgba(0,0,0,0.3)"
        maxWidth={800}
        p={6}
        m="10px auto"
        as="form"
      >
        <Progress
          hasStripe
          value={progress}
          mb="5%"
          mx="5%"
          isAnimated
        ></Progress>
        {step === 1 ? (
          <Form1
            getName={(q) => setName(q)}
            getAge={(q) => setAge(q)}
            getProfile={(q) => setProfile(q)}
          />
        ) : step === 2 ? (
          <Form2
            getAdhar={(q) => setAdhar(q)}
            getSpec={(q) => setSpec(q)}
            getEmail={(q) => setEmail(q)}
          />
        ) : (
          <Form3
            getLicenseNo={(q) => setLicenseNo(q)}
            getDegree={(q) => setDegree(q)}
          />
        )}
        <ButtonGroup mt="5%" w="100%">
          <Flex w="100%" justifyContent="space-between">
            <Flex>
              <Button
                onClick={() => {
                  setStep(step - 1);
                  setProgress(progress - 33.33);
                }}
                isDisabled={step === 1}
                colorScheme="teal"
                variant="solid"
                w="7rem"
                mr="5%"
              >
                Back
              </Button>
              <Button
                w="7rem"
                isDisabled={step === 3}
                onClick={() => {
                  setStep(step + 1);
                  if (step === 3) {
                    setProgress(100);
                  } else {
                    setProgress(progress + 33.33);
                  }
                }}
                colorScheme="teal"
                variant="outline"
              >
                Next
              </Button>
            </Flex>
            {step === 3 ? (
              <Button
                w="7rem"
                colorScheme="red"
                variant="solid"
                onClick={() => {
                  handleSubmit();
                }}
              >
                Submit
              </Button>
            ) : null}
          </Flex>
        </ButtonGroup>
      </Box>
    </>
  );
}
